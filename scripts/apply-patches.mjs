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

console.log('[apply-patches] expo-audio 原生补丁全部应用成功');