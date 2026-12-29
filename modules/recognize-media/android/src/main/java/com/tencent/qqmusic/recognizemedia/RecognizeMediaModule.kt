package com.tencent.qqmusic.recognizemedia

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.OpenableColumns
import android.provider.Settings
import android.util.Base64
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.TextView
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.IOException
import java.nio.ByteOrder
import kotlin.math.abs
import kotlin.math.roundToInt

/**
 * 听歌识曲的本地能力：
 *  - 选择本地音频/视频文件，用 MediaExtractor + MediaCodec 解码为 8kHz 单声道 16 位 PCM；
 *  - 悬浮窗权限检查与"识"字悬浮球（点击回到听歌识曲页）。
 */
class RecognizeMediaModule : Module() {
  private val requestCode = 0x5252
  private var pendingPromise: Promise? = null
  private var pendingMaxSeconds: Int = 10
  private var overlayView: View? = null

  private val appContextOrThrow: Context
    get() = requireNotNull(appContext.reactContext) { "React context unavailable" }

  override fun definition() = ModuleDefinition {
    Name("RecognizeMedia")

    AsyncFunction("pickAndDecode") { mode: String, maxSeconds: Int, promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject("no_activity", "无法打开文件选择器", null)
        return@AsyncFunction
      }
      if (pendingPromise != null) {
        promise.reject("busy", "已有文件正在处理，请稍候", null)
        return@AsyncFunction
      }
      pendingPromise = promise
      pendingMaxSeconds = maxSeconds.coerceIn(1, 30)

      val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
        addCategory(Intent.CATEGORY_OPENABLE)
        type = if (mode == "video") "video/*" else "audio/*"
        putExtra(
          Intent.EXTRA_MIME_TYPES,
          if (mode == "video") arrayOf("video/*") else arrayOf("audio/*")
        )
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      }

      try {
        activity.startActivityForResult(intent, requestCode)
      } catch (t: Throwable) {
        pendingPromise = null
        promise.reject("picker_failed", t.message ?: "无法打开文件选择器", t)
      }
    }

    OnActivityResult { _, payload ->
      if (payload.requestCode != requestCode) {
        return@OnActivityResult
      }
      val promise = pendingPromise ?: return@OnActivityResult
      pendingPromise = null
      if (payload.resultCode != Activity.RESULT_OK) {
        promise.resolve(null)
        return@OnActivityResult
      }
      val uri = payload.data?.data
      if (uri == null) {
        promise.resolve(null)
        return@OnActivityResult
      }

      val maxSeconds = pendingMaxSeconds
      val ctx = appContextOrThrow.applicationContext
      Thread {
        try {
          val filename = queryDisplayName(ctx, uri) ?: "未知文件"
          val pcm = decodeAudioToPcm(ctx, uri, 8000, maxSeconds)
          val result = mapOf(
            "base64" to Base64.encodeToString(pcm, Base64.NO_WRAP),
            "filename" to filename,
            "durationMs" to ((pcm.size / 2).toLong() * 1000L / 8000L),
            "sampleRate" to 8000
          )
          promise.resolve(result)
        } catch (t: Throwable) {
          promise.reject("decode_failed", t.message ?: "音频解码失败", t)
        }
      }.start()
    }

    AsyncFunction("hasOverlayPermission") { promise: Promise ->
      promise.resolve(Settings.canDrawOverlays(appContextOrThrow))
    }

    AsyncFunction("requestOverlayPermission") { promise: Promise ->
      val intent = Intent(
        Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
        Uri.parse("package:${appContextOrThrow.packageName}")
      ).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
      try {
        appContextOrThrow.startActivity(intent)
        promise.resolve(null)
      } catch (t: Throwable) {
        promise.reject("overlay_settings_failed", t.message ?: "无法打开悬浮窗权限设置", t)
      }
    }

    AsyncFunction("showOverlay") { promise: Promise ->
      Handler(Looper.getMainLooper()).post {
        promise.resolve(showOverlayInternal())
      }
    }

    AsyncFunction("hideOverlay") { promise: Promise ->
      Handler(Looper.getMainLooper()).post {
        hideOverlayInternal()
        promise.resolve(null)
      }
    }

    AsyncFunction("isOverlayShown") { promise: Promise ->
      promise.resolve(overlayView != null)
    }
  }

  private fun dp(value: Float): Int =
    (value * appContextOrThrow.resources.displayMetrics.density).toFloat().roundToInt()

  @SuppressLint("ClickableViewAccessibility")
  private fun showOverlayInternal(): Boolean {
    val ctx = appContextOrThrow.applicationContext
    if (!Settings.canDrawOverlays(ctx)) {
      return false
    }
    if (overlayView != null) {
      return true
    }

    val size = dp(56f)
    val bubble = TextView(ctx).apply {
      text = "识"
      textSize = 21f
      setTextColor(Color.WHITE)
      gravity = Gravity.CENTER
      includeFontPadding = false
      elevation = dp(8f).toFloat()
      background = GradientDrawable().apply {
        shape = GradientDrawable.OVAL
        colors = intArrayOf(Color.parseColor("#42B7FF"), Color.parseColor("#0B72FF"))
        setStroke(dp(2f), Color.WHITE)
      }
    }

    val windowManager = ctx.getSystemService(Context.WINDOW_SERVICE) as WindowManager
    val params = WindowManager.LayoutParams(
      size,
      size,
      WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
      WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
        WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
      PixelFormat.TRANSLUCENT
    ).apply {
      gravity = Gravity.TOP or Gravity.END
      x = dp(10f)
      y = dp(220f)
    }

    var startX = 0
    var startY = 0
    var touchX = 0f
    var touchY = 0f
    var moved = false

    bubble.setOnTouchListener { _, event ->
      when (event.action) {
        MotionEvent.ACTION_DOWN -> {
          startX = params.x
          startY = params.y
          touchX = event.rawX
          touchY = event.rawY
          moved = false
          false
        }
        MotionEvent.ACTION_MOVE -> {
          val dx = (event.rawX - touchX).toInt()
          val dy = (event.rawY - touchY).toInt()
          if (abs(dx) > dp(4f) || abs(dy) > dp(4f)) {
            moved = true
          }
          params.x = startX - dx
          params.y = startY + dy
          windowManager.updateViewLayout(bubble, params)
          true
        }
        MotionEvent.ACTION_UP -> {
          if (!moved) {
            launchRecognizePage()
          }
          true
        }
        else -> false
      }
    }

    return try {
      windowManager.addView(bubble, params)
      overlayView = bubble
      true
    } catch (t: Throwable) {
      false
    }
  }

  private fun hideOverlayInternal() {
    val view = overlayView ?: return
    overlayView = null
    try {
      val windowManager =
        appContextOrThrow.applicationContext.getSystemService(Context.WINDOW_SERVICE) as WindowManager
      windowManager.removeView(view)
    } catch (_: Throwable) {
      // 页面已退出或视图已被移除，忽略
    }
  }

  private fun launchRecognizePage() {
    val ctx = appContextOrThrow.applicationContext
    val deepLink = Intent(
      Intent.ACTION_VIEW,
      Uri.parse("kugou://recognize?auto=1&mode=live")
    ).apply {
      setPackage(ctx.packageName)
      addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    }
    try {
      ctx.startActivity(deepLink)
    } catch (_: Throwable) {
      try {
        ctx.packageManager.getLaunchIntentForPackage(ctx.packageName)?.let {
          it.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          ctx.startActivity(it)
        }
      } catch (_: Throwable) {
      }
    }
  }

  private fun queryDisplayName(ctx: Context, uri: Uri): String? {
    try {
      ctx.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
        ?.use { cursor ->
          if (cursor.moveToFirst()) {
            val index = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
            if (index >= 0) {
              return cursor.getString(index)
            }
          }
        }
    } catch (_: Throwable) {
    }
    return uri.lastPathSegment
  }

  /** 解码文件的首段音频为 8kHz 单声道 16 位小端 PCM。 */
  private fun decodeAudioToPcm(ctx: Context, uri: Uri, targetRate: Int, maxSeconds: Int): ByteArray {
    val pfd = ctx.contentResolver.openFileDescriptor(uri, "r")
      ?: throw IOException("无法读取所选文件")
    val extractor = MediaExtractor()
    var codec: MediaCodec? = null
    try {
      pfd.use { extractor.setDataSource(it.fileDescriptor) }

      var trackIndex = -1
      var inputFormat: MediaFormat? = null
      for (index in 0 until extractor.trackCount) {
        val format = extractor.getTrackFormat(index)
        val mime = format.getString(MediaFormat.KEY_MIME) ?: continue
        if (mime.startsWith("audio/")) {
          trackIndex = index
          inputFormat = format
          break
        }
      }
      if (trackIndex < 0 || inputFormat == null) {
        throw IOException(if (maxSeconds > 0) "所选文件中没有可识别的音轨" else "没有音轨")
      }
      extractor.selectTrack(trackIndex)

      val mime = inputFormat.getString(MediaFormat.KEY_MIME)
        ?: throw IOException("无法识别音频编码")
      var sampleRate = inputFormat.getInteger(MediaFormat.KEY_SAMPLE_RATE, 44100)
      var channels = inputFormat.getInteger(MediaFormat.KEY_CHANNEL_COUNT, 2).coerceAtLeast(1)
      var pcmEncoding = AudioFormat.ENCODING_PCM_16BIT

      val decoder = MediaCodec.createDecoderByType(mime)
      codec = decoder
      decoder.configure(inputFormat, null, null, 0)
      decoder.start()

      val samples = ShortList((sampleRate.toLong() * channels * maxSeconds).coerceAtMost(1_500_000L).toInt())
      val bufferInfo = MediaCodec.BufferInfo()
      var inputDone = false
      var outputDone = false
      var idleCount = 0

      while (!outputDone) {
        val rawLimit = sampleRate.toLong() * channels * (maxSeconds + 1)
        if (samples.size >= rawLimit) {
          break
        }

        if (!inputDone) {
          val inputIndex = decoder.dequeueInputBuffer(10_000)
          if (inputIndex >= 0) {
            val inputBuffer = decoder.getInputBuffer(inputIndex)
            if (inputBuffer == null) {
              inputDone = true
            } else {
              val size = extractor.readSampleData(inputBuffer, 0)
              if (size < 0) {
                decoder.queueInputBuffer(
                  inputIndex,
                  0,
                  0,
                  0,
                  MediaCodec.BUFFER_FLAG_END_OF_STREAM
                )
                inputDone = true
              } else {
                decoder.queueInputBuffer(inputIndex, 0, size, extractor.sampleTime, 0)
                extractor.advance()
              }
            }
          }
        }

        val outputIndex = decoder.dequeueOutputBuffer(bufferInfo, 10_000)
        when {
          outputIndex == MediaCodec.INFO_TRY_AGAIN_LATER -> {
            idleCount += 1
            if (inputDone && idleCount > 80) {
              break
            }
          }
          outputIndex == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED -> {
            idleCount = 0
            val outputFormat = decoder.outputFormat
            sampleRate = outputFormat.getInteger(MediaFormat.KEY_SAMPLE_RATE, sampleRate)
            channels = outputFormat.getInteger(MediaFormat.KEY_CHANNEL_COUNT, channels).coerceAtLeast(1)
            if (Build.VERSION.SDK_INT >= 24 && outputFormat.containsKey(MediaFormat.KEY_PCM_ENCODING)) {
              pcmEncoding = outputFormat.getInteger(MediaFormat.KEY_PCM_ENCODING, pcmEncoding)
            }
          }
          outputIndex >= 0 -> {
            idleCount = 0
            if (bufferInfo.size > 0) {
              val outputBuffer = decoder.getOutputBuffer(outputIndex)
              if (outputBuffer != null) {
                outputBuffer.position(bufferInfo.offset)
                outputBuffer.limit(bufferInfo.offset + bufferInfo.size)
                appendPcm(outputBuffer, pcmEncoding, samples)
              }
            }
            decoder.releaseOutputBuffer(outputIndex, false)
            if (bufferInfo.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) {
              outputDone = true
            }
          }
        }
      }

      try {
        decoder.stop()
      } catch (_: Throwable) {
      }

      val frameCount = samples.size / channels
      if (frameCount <= 0) {
        throw IOException("没有解码到音频内容")
      }

      val mono = ShortArray(frameCount)
      for (frame in 0 until frameCount) {
        var sum = 0
        val base = frame * channels
        for (channel in 0 until channels) {
          sum += samples.data[base + channel].toInt()
        }
        mono[frame] = (sum / channels).toShort()
      }

      val outputFrames = ((frameCount.toLong() * targetRate) / sampleRate)
        .coerceAtLeast(1L)
        .coerceAtMost((targetRate.toLong() * maxSeconds).coerceAtLeast(1L))
        .toInt()
      val output = ByteArray(outputFrames * 2)
      val step = if (outputFrames > 1) (frameCount - 1).toDouble() / (outputFrames - 1).toDouble() else 0.0
      for (index in 0 until outputFrames) {
        val position = index * step
        val left = position.toInt().coerceIn(0, frameCount - 1)
        val right = (left + 1).coerceAtMost(frameCount - 1)
        val ratio = position - left
        val value = (mono[left] * (1.0 - ratio) + mono[right] * ratio).roundToInt()
        output[index * 2] = (value and 0xFF).toByte()
        output[index * 2 + 1] = ((value shr 8) and 0xFF).toByte()
      }
      return output
    } finally {
      try {
        codec?.release()
      } catch (_: Throwable) {
      }
      try {
        extractor.release()
      } catch (_: Throwable) {
      }
      try {
        pfd.close()
      } catch (_: Throwable) {
      }
    }
  }

  private fun appendPcm(buffer: java.nio.ByteBuffer, encoding: Int, out: ShortList) {
    val ordered = buffer.order(ByteOrder.LITTLE_ENDIAN)
    if (encoding == AudioFormat.ENCODING_PCM_FLOAT) {
      val floatBuffer = ordered.asFloatBuffer()
      while (floatBuffer.hasRemaining()) {
        val value = (floatBuffer.get().coerceIn(-1f, 1f) * 32767f).roundToInt()
        out.add(value.toShort())
      }
      return
    }
    val shortBuffer = ordered.asShortBuffer()
    while (shortBuffer.hasRemaining()) {
      out.add(shortBuffer.get())
    }
  }

  private class ShortList(initialCapacity: Int) {
    var data = ShortArray(maxOf(1024, initialCapacity))
    var size = 0

    fun add(value: Short) {
      if (size >= data.size) {
        data = data.copyOf((data.size * 3) / 2 + 1024)
      }
      data[size] = value
      size += 1
    }
  }
}
