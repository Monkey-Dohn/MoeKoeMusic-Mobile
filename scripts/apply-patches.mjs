#!/usr/bin/env node
/**
 * 给 node_modules/expo-audio 打原生补丁（npm ci 之后、expo prebuild 之前执行）。
 *
 * 目的：让锁屏 / 通知栏 / 语音助手（小爱同学等）能够 上一首 / 下一首。
 * expo-audio 57.0.2 的原生锁屏实现里，MediaSession 明确移除了切歌命令，通知栏也只有
 * 播放暂停 + ±10 秒。本补丁：
 *   1) AudioMediaSessionCallback：允许 COMMAND_SEEK_TO_PREVIOUS / COMMAND_SEEK_TO_NEXT 等命令
 *   2) MetadataInjectingPlayer：拦截 seekToNext / seekToPrevious，通过回调发给 JS
 *   3) AudioControlsService：通知栏/媒体控件按钮改为 上一首 | 播放/暂停 | 下一首，
 *      并把命令交给 AudioPlayer.emitRemoteCommand()
 *   4) AudioPlayer：新增 emitRemoteCommand()，用 SharedObject 事件 "remoteCommand" 通知 JS
 * JS 侧在 src/features/player/store.ts 里监听 remoteCommand 并调用 skip(±1)。
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('node_modules/expo-audio/android/src/main/java/expo/modules/audio');

function load(rel) {
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) {
    throw new Error(`[apply-patches] 找不到文件: ${file}`);
  }
  return fs.readFileSync(file, 'utf8');
}

function save(rel, content) {
  fs.writeFileSync(path.join(ROOT, rel), content);
  console.log(`[apply-patches] 已修改 ${rel}`);
}

function replaceOnce(src, from, to, label) {
  if (src.includes(to)) {
    return src; // 已经是补丁后的内容
  }
  if (!src.includes(from)) {
    throw new Error(`[apply-patches] 未找到目标片段: ${label}`);
  }
  return src.replace(from, to);
}

function replaceAll(src, from, to, label) {
  if (src.includes(to)) {
    return src;
  }
  if (!src.includes(from)) {
    throw new Error(`[apply-patches] 未找到目标片段: ${label}`);
  }
  return src.split(from).join(to);
}

// ---------------------------------------------------------------------------
// 1) AudioMediaSessionCallback.kt —— 放开上一首/下一首命令
// ---------------------------------------------------------------------------
{
  const rel = 'service/AudioMediaSessionCallback.kt';
  let s = load(rel);
  s = replaceOnce(
    s,
    `            // Remove track navigation commands
            .remove(Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM)
            .remove(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM)
            .remove(Player.COMMAND_SEEK_TO_PREVIOUS)
            .remove(Player.COMMAND_SEEK_TO_NEXT)`,
    `            // Keep track navigation commands (patched: next/previous via JS queue)
            .add(Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM)
            .add(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM)
            .add(Player.COMMAND_SEEK_TO_PREVIOUS)
            .add(Player.COMMAND_SEEK_TO_NEXT)`,
    'AudioMediaSessionCallback: navigation commands'
  );
  save(rel, s);
}

// ---------------------------------------------------------------------------
// 2) MetadataInjectingPlayer.kt —— 拦截 seekToNext / seekToPrevious
// ---------------------------------------------------------------------------
{
  const rel = 'service/MetadataInjectingPlayer.kt';
  let s = load(rel);
  s = replaceOnce(
    s,
    `internal class MetadataInjectingPlayer(
  player: Player
) : ForwardingPlayer(player) {
  private val handler = Handler(applicationLooper)`,
    `internal class MetadataInjectingPlayer(
  player: Player,
  private val onRemoteCommand: ((String) -> Unit)? = null
) : ForwardingPlayer(player) {
  override fun getAvailableCommands(): Player.Commands {
    return super.getAvailableCommands().buildUpon()
      .addAll(
        Player.COMMAND_SEEK_TO_NEXT,
        Player.COMMAND_SEEK_TO_PREVIOUS,
        Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM,
        Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM
      )
      .build()
  }

  override fun seekToNext() {
    onRemoteCommand?.invoke("next")
  }

  override fun seekToPrevious() {
    onRemoteCommand?.invoke("previous")
  }

  override fun seekToNextMediaItem() {
    onRemoteCommand?.invoke("next")
  }

  override fun seekToPreviousMediaItem() {
    onRemoteCommand?.invoke("previous")
  }

  private val handler = Handler(applicationLooper)`,
    'MetadataInjectingPlayer: constructor + seek overrides'
  );
  save(rel, s);
}

// ---------------------------------------------------------------------------
// 3) AudioPlayer.kt —— emitRemoteCommand()
// ---------------------------------------------------------------------------
{
  const rel = 'AudioPlayer.kt';
  let s = load(rel);
  s = replaceOnce(
    s,
    `  fun clearLockScreenControls() {
    if (isActiveForLockScreen) {
      serviceConnection.playbackServiceBinder?.service?.unregisterPlayer()
    }
  }`,
    `  fun clearLockScreenControls() {
    if (isActiveForLockScreen) {
      serviceConnection.playbackServiceBinder?.service?.unregisterPlayer()
    }
  }

  /** 通过 SharedObject 事件把媒体控制命令（next/previous）传回 JS。 */
  fun emitRemoteCommand(command: String) {
    emit("remoteCommand", mapOf("command" to command))
  }`,
    'AudioPlayer: emitRemoteCommand'
  );
  save(rel, s);
}

// ---------------------------------------------------------------------------
// 4) AudioControlsService.kt —— 传入回调、通知栏按钮、处理 action
// ---------------------------------------------------------------------------
{
  const rel = 'service/AudioControlsService.kt';
  let s = load(rel);

  // 4.1 构造 MetadataInjectingPlayer 的地方（2 处），传入 remote command 回调
  s = replaceAll(
    s,
    `        val sessionPlayer = MetadataInjectingPlayer(resolveSessionPlayer(player, options)).apply {
          updateMetadata(metadata)
        }`,
    `        val sessionPlayer = MetadataInjectingPlayer(resolveSessionPlayer(player, options)) { command ->
          currentPlayer?.emitRemoteCommand(command)
        }.apply {
          updateMetadata(metadata)
        }`,
    'AudioControlsService: MetadataInjectingPlayer callback'
  );

  // 4.2 onStartCommand 处理通知栏按钮触发的 ACTION_NEXT / ACTION_PREVIOUS
  s = replaceOnce(
    s,
    `        ACTION_SEEK_FORWARD -> currentPlayerRef.seekTo(currentPlayerRef.currentPosition + SEEK_INTERVAL_MS)
        ACTION_SEEK_BACKWARD -> currentPlayerRef.seekTo(currentPlayerRef.currentPosition - SEEK_INTERVAL_MS)`,
    `        ACTION_SEEK_FORWARD -> currentPlayerRef.seekTo(currentPlayerRef.currentPosition + SEEK_INTERVAL_MS)
        ACTION_SEEK_BACKWARD -> currentPlayerRef.seekTo(currentPlayerRef.currentPosition - SEEK_INTERVAL_MS)
        ACTION_NEXT -> currentPlayer?.emitRemoteCommand("next")
        ACTION_PREVIOUS -> currentPlayer?.emitRemoteCommand("previous")`,
    'AudioControlsService: onStartCommand actions'
  );

  // 4.3 Android 13+ 媒体控件自定义按钮：上一首 | 播放暂停 | 下一首
  s = replaceOnce(
    s,
    `    // Add seek backward button if enabled
    if (currentOptions?.showSeekBackward == true) {
      mediaButtons.add(
        CommandButton.Builder(CommandButton.ICON_SKIP_BACK_10)
          .setDisplayName("Seek Backward")
          .setEnabled(true)
          .setSessionCommand(SessionCommand(ACTION_SEEK_BACKWARD, Bundle.EMPTY))
          .setSlots(CommandButton.SLOT_BACK)
          .build()
      )
    }`,
    `    // Previous track button (patched)
    mediaButtons.add(
      CommandButton.Builder(CommandButton.ICON_PREVIOUS)
        .setDisplayName("Previous")
        .setEnabled(true)
        .setPlayerCommand(Player.COMMAND_SEEK_TO_PREVIOUS)
        .setSlots(CommandButton.SLOT_BACK)
        .build()
    )`,
    'AudioControlsService: custom layout back'
  );

  s = replaceOnce(
    s,
    `    // Add seek forward button if enabled
    if (currentOptions?.showSeekForward == true) {
      mediaButtons.add(
        CommandButton.Builder(CommandButton.ICON_SKIP_FORWARD_10)
          .setDisplayName("Seek Forward")
          .setEnabled(true)
          .setSessionCommand(SessionCommand(ACTION_SEEK_FORWARD, Bundle.EMPTY))
          .setSlots(CommandButton.SLOT_FORWARD)
          .build()
      )
    }`,
    `    // Next track button (patched)
    mediaButtons.add(
      CommandButton.Builder(CommandButton.ICON_NEXT)
        .setDisplayName("Next")
        .setEnabled(true)
        .setPlayerCommand(Player.COMMAND_SEEK_TO_NEXT)
        .setSlots(CommandButton.SLOT_FORWARD)
        .build()
    )`,
    'AudioControlsService: custom layout forward'
  );

  // 4.4 Android 12 及以下的旧式通知栏按钮
  s = replaceOnce(
    s,
    `      if (currentOptions?.showSeekBackward == true) {
        builder.addAction(
          NotificationCompat.Action(
            androidx.media3.session.R.drawable.media3_icon_skip_back,
            "Seek Backward",
            buildActionPendingIntent(ACTION_SEEK_BACKWARD)
          )
        )
        compactViewIndices.add(currentIndex)
        currentIndex++
      }`,
    `      builder.addAction(
        NotificationCompat.Action(
          androidx.media3.session.R.drawable.media3_icon_previous,
          "Previous",
          buildActionPendingIntent(ACTION_PREVIOUS)
        )
      )
      compactViewIndices.add(currentIndex)
      currentIndex++`,
    'AudioControlsService: notification previous action'
  );

  s = replaceOnce(
    s,
    `      if (currentOptions?.showSeekForward == true) {
        builder.addAction(
          NotificationCompat.Action(
            androidx.media3.session.R.drawable.media3_icon_skip_forward,
            "Seek Forward",
            buildActionPendingIntent(ACTION_SEEK_FORWARD)
          )
        )
        compactViewIndices.add(currentIndex)
      }`,
    `      builder.addAction(
        NotificationCompat.Action(
          androidx.media3.session.R.drawable.media3_icon_next,
          "Next",
          buildActionPendingIntent(ACTION_NEXT)
        )
      )
      compactViewIndices.add(currentIndex)`,
    'AudioControlsService: notification next action'
  );

  // 4.5 常量
  s = replaceOnce(
    s,
    `    private const val ACTION_TOGGLE = "expo.modules.audio.action.TOGGLE"`,
    `    private const val ACTION_TOGGLE = "expo.modules.audio.action.TOGGLE"
    private const val ACTION_NEXT = "expo.modules.audio.action.NEXT"
    private const val ACTION_PREVIOUS = "expo.modules.audio.action.PREVIOUS"`,
    'AudioControlsService: action constants'
  );

  save(rel, s);
}

// ---------------------------------------------------------------------------
// 4.6) AudioControlsService / AudioPlayer —— 息屏后台播放防暂停
//   - 前台服务在整个播放会话中始终保持 foreground，切歌/缓冲瞬间也不降级；
//   - 首帧 onStartCommand 在播放器尚未 attach 时不再 stopForeground；
//   - ExoPlayer 开启本地唤醒锁（不持有 WiFi 锁），避免锁屏后 CPU 休眠把音频停住，同时省电。
// ---------------------------------------------------------------------------
{
  const rel = 'service/AudioControlsService.kt';
  let s = load(rel);
  s = replaceOnce(
    s,
    `    if (currentPlayerRef == null || context == null) {
      stopForeground(STOP_FOREGROUND_REMOVE)
      return super.onStartCommand(intent, flags, startId)
    }`,
    `    if (currentPlayerRef == null || context == null) {
      // patched: keep the placeholder foreground notification until the player attaches.
      return super.onStartCommand(intent, flags, startId)
    }`,
    'AudioControlsService: keep initial foreground'
  );
  s = replaceOnce(
    s,
    `  private fun postOrStartForegroundNotificationNow(startInForeground: Boolean) {
    val notificationManager = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
    val notification = buildNotification() ?: return

    if (startInForeground) {
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
          startForeground(
            notificationId,
            notification,
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
          )
        } else {
          startForeground(notificationId, notification)
        }
      } catch (e: Exception) {
        appContext?.jsLogger?.error(
          getPlaybackServiceErrorMessage("Failed to start the expo-audio foreground service for lock screen controls"),
          e
        )
      }
    } else {
      notificationManager.notify(notificationId, notification)
    }
  }`,
    `  private fun postOrStartForegroundNotificationNow(startInForeground: Boolean) {
    val notificationManager = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
    val notification = buildNotification() ?: return

    // patched: keep foreground while playing or while playWhenReady (covers track
    // transitions / buffering), but fall back to a plain notification when paused
    // so a paused player doesn't keep a foreground service burning battery.
    val shouldForeground = startInForeground || currentPlayer?.ref?.playWhenReady == true
    if (shouldForeground) {
      try {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
          startForeground(
            notificationId,
            notification,
            ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
          )
        } else {
          startForeground(notificationId, notification)
        }
      } catch (e: Exception) {
        appContext?.jsLogger?.error(
          getPlaybackServiceErrorMessage("Failed to start the expo-audio foreground service for lock screen controls"),
          e
        )
        try {
          notificationManager.notify(notificationId, notification)
        } catch (_: Throwable) {
        }
      }
    } else {
      notificationManager.notify(notificationId, notification)
    }
  }`,
    'AudioControlsService: always keep foreground'
  );
  save(rel, s);

  const playerRel = 'AudioPlayer.kt';
  let ps = load(playerRel);
  ps = replaceOnce(
    ps,
    `  player = ExoPlayer.Builder(context)
    .setLooper(context.mainLooper)
    .setAudioAttributes(AudioAttributes.DEFAULT, false)`,
    `  player = ExoPlayer.Builder(context)
    .setLooper(context.mainLooper)
    .setWakeMode(C.WAKE_MODE_LOCAL)
    .setAudioAttributes(AudioAttributes.DEFAULT, false)`,
    'AudioPlayer: enable wake mode (local)'
  );
  save(playerRel, ps);
}

// ---------------------------------------------------------------------------
// 5) 音效（均衡器 / 低音增强 / 环绕）补丁
// ---------------------------------------------------------------------------
{
  const rel = 'AudioPlayer.kt';
  let s = load(rel);
  s = replaceOnce(
    s,
    `import android.media.audiofx.Visualizer`,
    `import android.media.audiofx.BassBoost
import android.media.audiofx.Equalizer
import android.media.audiofx.Visualizer
import android.media.audiofx.Virtualizer
import android.os.Handler
import android.os.Looper`,
    'AudioPlayer: sound effect imports'
  );
  s = replaceOnce(
    s,
    `  private var samplingEnabled = false
  private var visualizer: Visualizer? = null`,
    `  private var samplingEnabled = false
  private var visualizer: Visualizer? = null
  private var soundEffectPreset = 0
  private var soundEffectSessionId = 0
  private var equalizer: Equalizer? = null
  private var bassBoost: BassBoost? = null
  private var virtualizer: Virtualizer? = null
  private val soundEffectHandler = Handler(Looper.getMainLooper())
  private val soundEffectRetry = Runnable { applySoundEffect() }`,
    'AudioPlayer: sound effect fields'
  );
  s = replaceOnce(
    s,
    `    ref.setMediaSource(source)
    ref.prepare()
    startUpdating()`,
    `    ref.setMediaSource(source)
    ref.prepare()
    startUpdating()
    scheduleSoundEffectApply()`,
    'AudioPlayer: apply sound effect after setMediaSource'
  );
  s = replaceOnce(
    s,
    `  override fun sharedObjectDidRelease() {`,
    String.raw`  fun setSoundEffect(preset: Int) {
    soundEffectPreset = preset.coerceIn(0, 5)
    applySoundEffect()
    scheduleSoundEffectApply()
  }

  fun scheduleSoundEffectApply() {
    if (soundEffectPreset == 0) {
      return
    }
    soundEffectHandler.removeCallbacks(soundEffectRetry)
    soundEffectHandler.postDelayed(soundEffectRetry, 250)
    soundEffectHandler.postDelayed(soundEffectRetry, 1000)
  }

  private fun releaseSoundEffects() {
    try { equalizer?.release() } catch (_: Throwable) {}
    try { bassBoost?.release() } catch (_: Throwable) {}
    try { virtualizer?.release() } catch (_: Throwable) {}
    equalizer = null
    bassBoost = null
    virtualizer = null
    soundEffectSessionId = 0
  }

  private fun applySoundEffect() {
    val sessionId = ref.audioSessionId
    if (sessionId == 0) {
      return
    }
    if (sessionId != soundEffectSessionId || equalizer == null) {
      releaseSoundEffects()
      try {
        equalizer = Equalizer(0, sessionId)
        bassBoost = BassBoost(0, sessionId)
        virtualizer = Virtualizer(0, sessionId)
        soundEffectSessionId = sessionId
      } catch (_: Throwable) {
        releaseSoundEffects()
        return
      }
    }
    applySoundEffectPreset()
  }

  private fun applySoundEffectPreset() {
    val eq = equalizer ?: return
    try {
      val preset = soundEffectPreset.coerceIn(0, 5)
      val range = eq.bandLevelRange
      val min = range[0].toInt()
      val max = range[1].toInt()
      val curves = arrayOf(
        floatArrayOf(0f, 0f, 0f, 0f, 0f),
        floatArrayOf(2.5f, 1.5f, 0f, 1.0f, 2.0f),
        floatArrayOf(6.0f, 3.5f, 0.5f, 0f, 0.5f),
        floatArrayOf(-2.0f, 0.5f, 4.0f, 3.0f, 0.5f),
        floatArrayOf(3.0f, 1.0f, 0f, 1.5f, 3.0f),
        floatArrayOf(1.0f, 2.0f, 2.5f, 1.0f, -1.0f)
      )
      val curve = curves[preset]
      val bandCount = eq.numberOfBands.toInt()
      for (i in 0 until bandCount) {
        val freqHz = eq.getCenterFreq(i.toShort()) / 1000f
        val gainDb = interpolateSoundCurve(curve, freqHz)
        val level = (gainDb * 100f).toInt().coerceIn(min, max)
        eq.setBandLevel(i.toShort(), level.toShort())
      }
      eq.enabled = preset != 0
      bassBoost?.let { effect ->
        effect.setStrength(if (preset == 2) 800.toShort() else 0.toShort())
        effect.enabled = preset == 2
      }
      virtualizer?.let { effect ->
        effect.setStrength(if (preset == 1) 700.toShort() else if (preset == 4) 350.toShort() else 0.toShort())
        effect.enabled = preset == 1 || preset == 4
      }
    } catch (_: Throwable) {
    }
  }

  private fun interpolateSoundCurve(curve: FloatArray, freqHz: Float): Float {
    val freqs = floatArrayOf(60f, 230f, 910f, 3600f, 14000f)
    if (freqHz <= freqs[0]) return curve[0]
    for (i in 1 until freqs.size) {
      if (freqHz <= freqs[i]) {
        val t = kotlin.math.ln(freqHz / freqs[i - 1]) / kotlin.math.ln(freqs[i] / freqs[i - 1])
        return curve[i - 1] + (curve[i] - curve[i - 1]) * t
      }
    }
    return curve[curve.size - 1]
  }

  override fun sharedObjectDidRelease() {`,
    'AudioPlayer: sound effect implementation'
  );
  s = replaceOnce(
    s,
    `    visualizer?.release()
    super.releasePlayer()`,
    `    visualizer?.release()
    soundEffectHandler.removeCallbacks(soundEffectRetry)
    releaseSoundEffects()
    super.releasePlayer()`,
    'AudioPlayer: release sound effects'
  );
  save(rel, s);
}

{
  const rel = 'AudioModule.kt';
  let s = load(rel);
  s = replaceOnce(
    s,
    `      Function("setAudioSamplingEnabled") { player: AudioPlayer, enabled: Boolean ->
        runOnMain {
          player.setSamplingEnabled(enabled)
        }
      }`,
    `      Function("setAudioSamplingEnabled") { player: AudioPlayer, enabled: Boolean ->
        runOnMain {
          player.setSamplingEnabled(enabled)
        }
      }

      Function("setSoundEffect") { player: AudioPlayer, preset: Int ->
        runOnMain {
          player.setSoundEffect(preset)
        }
      }`,
    'AudioModule: setSoundEffect function'
  );
  s = replaceOnce(
    s,
    `        runOnMain {
          if (!focusAcquired) {
            requestAudioFocus()
          }
          player.ref.play()
        }`,
    `        runOnMain {
          if (!focusAcquired) {
            requestAudioFocus()
          }
          player.ref.play()
          player.scheduleSoundEffectApply()
        }`,
    'AudioModule: schedule effect after play'
  );
  save(rel, s);
}

// ---------------------------------------------------------------------------
// 4.4) AudioPlayer.kt —— 耳机断开后暂停播放
//    监听音频输出设备移除（有线耳机 / 蓝牙 A2DP/SCO / BLE 耳机 / USB 耳机 / 助听器），
//    断开时立即 pause，避免声音从手机扬声器继续外放。
// ---------------------------------------------------------------------------
{
  const rel = 'AudioPlayer.kt';
  let s = load(rel);
  s = replaceOnce(
    s,
    `import android.Manifest
import android.content.Context`,
    `import android.Manifest
import android.content.Context
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioManager`,
    'AudioPlayer: headset callback imports'
  );
  s = replaceOnce(
    s,
    `  init {
    installPlayerListeners()
    source?.let {`,
    `  private val headsetDeviceCallback = object : AudioDeviceCallback() {
    private fun isHeadsetType(type: Int): Boolean = when (type) {
      AudioDeviceInfo.TYPE_WIRED_HEADSET,
      AudioDeviceInfo.TYPE_WIRED_HEADPHONES,
      AudioDeviceInfo.TYPE_BLUETOOTH_A2DP,
      AudioDeviceInfo.TYPE_BLUETOOTH_SCO,
      AudioDeviceInfo.TYPE_USB_HEADSET,
      AudioDeviceInfo.TYPE_HEARING_AID,
      AudioDeviceInfo.TYPE_BLE_HEADSET -> true
      else -> false
    }

    override fun onAudioDevicesRemoved(removedDevices: Array<out AudioDeviceInfo>?) {
      if (!ref.isPlaying && !intendedPlayingState) {
        return
      }
      val removedHeadset = removedDevices?.any { isHeadsetType(it.type) } ?: false
      if (!removedHeadset) {
        return
      }
      // 蓝牙切换音频通路时会短暂上报“移除”，延迟确认确实没有耳机输出再暂停，
      // 避免听歌途中被误判成耳机断开而自己暂停。
      Handler(Looper.getMainLooper()).postDelayed({
        if (!ref.isPlaying && !intendedPlayingState) {
          return@postDelayed
        }
        try {
          val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
          val stillHasHeadset = audioManager
            .getDevices(AudioManager.GET_DEVICES_OUTPUTS)
            .any { isHeadsetType(it.type) }
          if (!stillHasHeadset) {
            ref.pause()
          }
        } catch (_: Throwable) {
          ref.pause()
        }
      }, 700)
    }
  }

  init {
    installPlayerListeners()
    try {
      val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
      audioManager.registerAudioDeviceCallback(headsetDeviceCallback, Handler(Looper.getMainLooper()))
    } catch (_: Throwable) {
    }
    source?.let {`,
    'AudioPlayer: pause on headset disconnect'
  );
  s = replaceOnce(
    s,
    `  override fun releasePlayer() {
    mediaSession.release()`,
    `  override fun releasePlayer() {
    try {
      val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
      audioManager.unregisterAudioDeviceCallback(headsetDeviceCallback)
    } catch (_: Throwable) {
    }
    mediaSession.release()`,
    'AudioPlayer: unregister headset callback'
  );
  save(rel, s);
}

// ---------------------------------------------------------------------------
// 4.7) BaseAudioPlayer.kt —— 播放/缓冲/播完时上报状态（暂停时不上报以省电）
//     原实现只在 playing=true 时定时 sendStatusUpdate；播完瞬间 didJustFinish
//     一旦丢失或 JS 当时忙，后续再也不会有状态事件，就会停在结尾不自动下一首。
//     播完(STATE_ENDED)和缓冲中持续补发状态，但手动暂停(READY + !playing)不唤醒 JS。
// ---------------------------------------------------------------------------
{
  const rel = 'BaseAudioPlayer.kt';
  let s = load(rel);
  s = replaceOnce(
    s,
    `      .onEach {
        if (playing) {
          sendStatusUpdate()
        }
      }`,
    `      .onEach {
        // patched: keep emitting while playing/buffering/ended so a missed
        // didJustFinish event cannot stall auto-next; stay silent when paused.
        val playbackState = ref.playbackState
        if (playing || playbackState == Player.STATE_BUFFERING || playbackState == Player.STATE_ENDED) {
          sendStatusUpdate()
        }
      }`,
    'BaseAudioPlayer: emit status while buffering/ended'
  );
  save(rel, s);
}

// ---------------------------------------------------------------------------
// 5) BaseServiceConnection.kt —— 后台/锁屏启动播放服务更稳
//    原实现直接 startService()：Android 8+ 后台调用可能抛异常；改用
//    startForegroundService（AudioControlsService.onStartCommand 会立即
//    startForeground）并捕获限制异常，失败时不让 setActiveForLockScreen 中断播放。
// ---------------------------------------------------------------------------
{
  const rel = 'service/BaseServiceConnection.kt';
  let s = load(rel);
  s = replaceOnce(
    s,
    `        startService(intent)

        val flags = if (Build.VERSION.SDK_INT >= 29) {
          BIND_AUTO_CREATE or BIND_INCLUDE_CAPABILITIES
        } else {
          BIND_AUTO_CREATE
        }

        return bindService(intent, serviceConnection, flags)`,
    `        try {
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(intent)
          } else {
            startService(intent)
          }
        } catch (e: Exception) {
          Log.w(TAG, "startService blocked by background restrictions: " + e.message)
          return false
        }

        val flags = if (Build.VERSION.SDK_INT >= 29) {
          BIND_AUTO_CREATE or BIND_INCLUDE_CAPABILITIES
        } else {
          BIND_AUTO_CREATE
        }

        return try {
          bindService(intent, serviceConnection, flags)
        } catch (e: Exception) {
          Log.w(TAG, "bindService failed: " + e.message)
          false
        }`,
    'BaseServiceConnection: background-safe start'
  );
  save(rel, s);
}

console.log('[apply-patches] expo-audio 原生补丁全部应用成功');