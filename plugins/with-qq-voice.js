/**
 * 移植 QQ 音乐的小爱语音接入协议（仅自用测试）：
 *  - 包名改成 com.tencent.qqmusic 后，小爱会按 QQ 音乐 SDK 的组件名绑定
 *    com.tencent.qqmusic.third.api.QQMusicApiService；
 *  - 官方协议是 AIDL：IQQMusicApi.execute/executeAsync(方法名, Bundle)，
 *    这里用手写 Binder 实现同样的 descriptor / transaction 码；
 *  - 收到 voiceShortcut("favorite") / playFolderType / voicePlay 后，统一转成
 *    kugou:///voice?... 深链交给 JS 侧 /voice 页面执行“播放我喜欢/搜索播放/播控”。
 */
const { withAndroidManifest, withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const SERVICE_NAME = 'com.tencent.qqmusic.third.api.QQMusicApiService';

function ensureArray(obj, key) {
  if (!Array.isArray(obj[key])) {
    obj[key] = obj[key] ? [obj[key]] : [];
  }
  return obj[key];
}

function upsertChild(list, node) {
  const name = node.$['android:name'];
  const index = list.findIndex((item) => item.$ && item.$['android:name'] === name);
  if (index >= 0) {
    list[index] = node;
  } else {
    list.push(node);
  }
}

function withQQVoiceManifest(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    const application = manifest.application && manifest.application[0];
    if (!application) {
      return cfg;
    }

    const services = ensureArray(application, 'service');
    upsertChild(services, {
      $: {
        'android:name': SERVICE_NAME,
        'android:exported': 'true',
        'android:enabled': 'true',
      },
      'intent-filter': [
        {
          action: [{ $: { 'android:name': SERVICE_NAME } }],
        },
      ],
    });

    return cfg;
  });
}

const QQ_VOICE_SERVICE_KT = `package com.tencent.qqmusic.third.api

import android.app.Service
import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.net.Uri
import android.os.Binder
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Parcel
import android.util.Base64
import android.util.Log
import android.view.KeyEvent
import android.widget.Toast
import com.facebook.react.ReactApplication
import com.facebook.react.ReactInstanceEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import java.io.File
import org.json.JSONArray
import org.json.JSONObject

/**
 * QQ 音乐第三方 SDK 的宿主 Service（AIDL: com.tencent.qqmusic.third.api.contract.IQQMusicApi）。
 * 只实现自用需要的子集：语音点歌、播放我喜欢、简单播控。
 */
class QQMusicApiService : Service() {
    private val binder = QQMusicBinder()

    override fun onBind(intent: Intent?): IBinder = binder

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        stopSelf(startId)
        return START_NOT_STICKY
    }

    inner class QQMusicBinder : Binder() {
        override fun onTransact(code: Int, data: Parcel, reply: Parcel?, flags: Int): Boolean {
            return try {
                when (code) {
                    1 -> {
                        data.enforceInterface(API_DESCRIPTOR)
                        val action = data.readString() ?: ""
                        val args = if (data.readInt() != 0) Bundle.CREATOR.createFromParcel(data) else null
                        val result = handle(action, args)
                        if (reply != null) {
                            reply.writeNoException()
                            reply.writeInt(1)
                            result.writeToParcel(reply, 0)
                        }
                        true
                    }
                    2 -> {
                        data.enforceInterface(API_DESCRIPTOR)
                        val action = data.readString() ?: ""
                        val args = if (data.readInt() != 0) Bundle.CREATOR.createFromParcel(data) else null
                        val callback = data.readStrongBinder()
                        val result = handle(action, args)
                        replyCallback(callback, result)
                        if (reply != null) reply.writeNoException()
                        true
                    }
                    3, 4 -> {
                        data.enforceInterface(API_DESCRIPTOR)
                        data.createStringArrayList()
                        data.readStrongBinder()
                        val result = okBundle()
                        if (reply != null) {
                            reply.writeNoException()
                            reply.writeInt(1)
                            result.writeToParcel(reply, 0)
                        }
                        true
                    }
                    else -> super.onTransact(code, data, reply, flags)
                }
            } catch (t: Throwable) {
                Log.w(TAG, "onTransact failed code=" + code, t)
                try {
                    if (reply != null) {
                        reply.writeNoException()
                        reply.writeInt(0)
                    }
                } catch (_: Throwable) {
                }
                true
            }
        }
    }

    private fun replyCallback(callback: IBinder?, bundle: Bundle) {
        if (callback == null) return
        try {
            val parcel = Parcel.obtain()
            parcel.writeInterfaceToken(CALLBACK_DESCRIPTOR)
            parcel.writeInt(1)
            bundle.writeToParcel(parcel, 0)
            callback.transact(1, parcel, null, 1)
            parcel.recycle()
        } catch (t: Throwable) {
            Log.w(TAG, "replyCallback failed", t)
        }
    }

    private fun bundleWithCode(code: Int): Bundle = Bundle().apply {
        putInt("code", code)
    }

    private fun okBundle(): Bundle = bundleWithCode(0)

    private fun okString(value: String): Bundle = okBundle().apply {
        putString("data", value)
    }

    private fun okInt(value: Int): Bundle = okBundle().apply {
        putInt("data", value)
    }

    private fun okLong(value: Long): Bundle = okBundle().apply {
        putLong("data", value)
    }

    private fun okBool(value: Boolean): Bundle = okBundle().apply {
        putBoolean("data", value)
    }

    private fun handle(action: String, args: Bundle?): Bundle {
        Log.i(TAG, "action=" + action + " args=" + dumpBundle(args))
        return when (action) {
            "hi" -> okString("22.0.0")
            "voiceShortcut" -> {
                val intent = args?.getString("intent") ?: ""
                when {
                    intent.contains("fav", true) || intent.contains("like", true) || intent.contains("喜欢", true) -> {
                        dispatchCommand("PLAY_FAVORITE", emptyMap(), true)
                    }
                    intent.contains("recent", true) -> dispatchCommand("PLAY_RECENT", emptyMap(), true)
                    intent.contains("local", true) -> dispatchCommand("PLAY_LOCAL", emptyMap(), true)
                    else -> Log.i(TAG, "unknown voiceShortcut intent=" + intent)
                }
                okBundle()
            }
            "voicePlay" -> {
                val query = args?.getString("query")?.trim().orEmpty()
                val slots = args?.getStringArrayList("slotList") ?: ArrayList()
                Log.i(TAG, "voicePlay query=" + query + " slots=" + slots)
                val keyword = if (query.isNotEmpty()) query else slots.joinToString(" ")
                if (keyword.isNotEmpty()) {
                    dispatchCommand("PLAY_MUSIC", mapOf("keyword" to keyword, "slots" to slots.joinToString("|")), true)
                }
                okBundle()
            }
            "search" -> {
                val keyword = args?.getString("keyword")?.trim().orEmpty()
                Log.i(TAG, "search keyword=" + keyword + " type=" + args?.getInt("searchType", 0))
                okString(searchResultJson(keyword))
            }
            "playSongMid" -> {
                val mids = args?.getStringArrayList("midList") ?: ArrayList()
                playEncodedQueries(mids)
                okBundle()
            }
            "playSongMidAtIndex" -> {
                val mids = args?.getStringArrayList("midList") ?: ArrayList()
                playEncodedQueries(mids)
                okBundle()
            }
            "playSongId" -> {
                val ids = args?.getStringArrayList("songIdList") ?: ArrayList()
                playEncodedQueries(ids)
                okBundle()
            }
            "playSongIdAtIndex" -> {
                val ids = args?.getStringArrayList("songIdList") ?: ArrayList()
                playEncodedQueries(ids)
                okBundle()
            }
            "playFolderType" -> {
                Log.i(
                    TAG,
                    "playFolderType folderId=" + args?.getString("folderId") +
                        " folderType=" + args?.getInt("folderType", 0)
                )
                dispatchCommand("PLAY_FAVORITE", emptyMap(), true)
                okBundle()
            }
            "getFavouriteFolderId" -> okString(FAV_FOLDER_ID)
            "getFolderList", "getUserFolderList" -> {
                val folderType = args?.getInt("folderType", 5) ?: 5
                val page = args?.getInt("page", 1) ?: 1
                Log.i(TAG, "folderList type=" + folderType + " page=" + page)
                folderListBundle(folderType, page)
            }
            "getSongList", "getUserSongList" -> {
                val folderId = args?.getString("folderId") ?: ""
                val folderType = args?.getInt("folderType", 0) ?: 0
                val page = args?.getInt("page", 1) ?: 1
                Log.i(TAG, "songList folderId=" + folderId + " type=" + folderType + " page=" + page)
                songListBundle(page)
            }
            "getLoginState" -> okInt(2)
            "getPlaybackState" -> okInt(playbackState())
            "getPlayMode" -> okInt(playMode())
            "getTotalTime" -> okLong(readVoiceState()?.optLong("durationMs", 0L) ?: 0L)
            "getCurrTime" -> okLong(0)
            "getCurrentSong" -> {
                val state = readVoiceState()
                val hash = state?.optString("hash").orEmpty()
                if (state == null || hash.isEmpty()) okBundle() else okString(currentSongJson(state, hash).toString())
            }
            "getCurrentSongIndexInList" -> okInt(readVoiceState()?.optInt("index", 0) ?: 0)
            "getEncryptedUin" -> okString("kg_local")
            "isNewUser" -> okBool(false)
            "isQQMusicForeground" -> okInt(0)
            "isFavouriteMid" -> okBundle().apply {
                val mids = args?.getStringArrayList("midList") ?: ArrayList()
                val ids = args?.getStringArrayList("idList") ?: ArrayList()
                val state = readVoiceState()
                val likedHashes = likedHashSet(state)
                val currentHash = state?.optString("hash").orEmpty()
                val currentLiked = state?.optBoolean("liked", false) == true
                val count = maxOf(mids.size, ids.size)
                val flags = BooleanArray(count)
                for (index in 0 until count) {
                    val hash = hashFromVoiceKey(mids.getOrNull(index)) ?: hashFromVoiceKey(ids.getOrNull(index))
                    flags[index] = hash != null && (
                        likedHashes.contains(hash) || (hash == currentHash && currentLiked)
                    )
                }
                putBooleanArray("data", flags)
            }
            "isFavouriteLocalPath" -> okBundle().apply {
                val paths = args?.getStringArrayList("localPathList") ?: ArrayList()
                putBooleanArray("data", BooleanArray(paths.size) { false })
            }
            "addToFavourite" -> {
                val mids = args?.getStringArrayList("midList") ?: ArrayList()
                applyFavouriteAction(mids, true)
                okBundle()
            }
            "removeFromFavourite" -> {
                val mids = args?.getStringArrayList("midList") ?: ArrayList()
                applyFavouriteAction(mids, false)
                okBundle()
            }
            "playMusic", "resumeMusic" -> {
                dispatchMediaKey(KeyEvent.KEYCODE_MEDIA_PLAY)
                dispatchCommand("MEDIA_BUTTON", mapOf("keyCode" to "126"), false)
                okInt(0)
            }
            "pauseMusic", "stopMusic" -> {
                dispatchMediaKey(KeyEvent.KEYCODE_MEDIA_PAUSE)
                dispatchCommand("MEDIA_BUTTON", mapOf("keyCode" to "127"), false)
                okInt(0)
            }
            "skipToNext" -> {
                dispatchCommand("MEDIA_BUTTON", mapOf("keyCode" to "87"), false)
                okInt(0)
            }
            "skipToPrevious" -> {
                dispatchCommand("MEDIA_BUTTON", mapOf("keyCode" to "88"), false)
                okInt(0)
            }
            "playFromChorus" -> okBundle()
            "setPlayMode" -> okBundle()
            "openQQMusic" -> {
                dispatchActivity("OPEN_APP", emptyMap(), false)
                okBundle()
            }
            else -> {
                Log.i(TAG, "unhandled action=" + action)
                okBundle()
            }
        }
    }

    /** 直接向系统媒体会话发暂停/播放键，避免仅依赖 Headless JS 导致小爱停不下来。 */
    private fun dispatchMediaKey(keyCode: Int) {
        try {
            val audioManager = getSystemService(Context.AUDIO_SERVICE) as AudioManager
            audioManager.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, keyCode))
            audioManager.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_UP, keyCode))
        } catch (t: Throwable) {
            Log.w(TAG, "dispatchMediaKey failed key=" + keyCode, t)
        }
    }

    private fun playEncodedQueries(values: List<String>) {
        if (values.any { it == FAV_FOLDER_ID || it == FAV_FOLDER_ID + ":play" }) {
            dispatchCommand("PLAY_FAVORITE", emptyMap(), true)
            return
        }
        val currentHash = values.firstNotNullOfOrNull { hashFromVoiceKey(it) }
        if (currentHash != null) {
            val state = readVoiceState()
            if (state != null && currentHash == state.optString("hash")) {
                dispatchCommand("MEDIA_BUTTON", mapOf("keyCode" to "126"), false)
                return
            }
            val title = state?.optString("title").orEmpty()
            val artist = state?.optString("artist").orEmpty()
            val keyword = (title + " " + artist).trim()
            if (keyword.isNotEmpty()) {
                dispatchCommand("PLAY_MUSIC", mapOf("keyword" to keyword), true)
            }
            return
        }
        val queries = values.mapNotNull { decodeQuery(it) }.filter { it.isNotEmpty() }
        if (queries.isNotEmpty()) {
            dispatchCommand("PLAY_MUSIC", mapOf("keyword" to queries[0]), true)
        }
    }

    private fun readVoiceState(): JSONObject? {
        return try {
            val file = File(this@QQMusicApiService.filesDir, STATE_FILE)
            if (!file.exists()) null else JSONObject(file.readText())
        } catch (_: Throwable) {
            null
        }
    }

    private fun likedHashSet(state: JSONObject?): Set<String> {
        val result = HashSet<String>()
        val array = state?.optJSONArray("likedHashes") ?: return result
        for (index in 0 until array.length()) {
            val value = array.optString(index)
            if (value.isNotEmpty()) result.add(value)
        }
        return result
    }

    private fun normalizeMatch(value: String): String =
        value.lowercase().filter { it.isLetterOrDigit() }

    private fun hashFromVoiceKey(value: String?): String? {
        if (value == null) return null
        return if (value.startsWith("kgh:")) value.removePrefix("kgh:") else null
    }

    private fun playbackState(): Int {
        val state = readVoiceState() ?: return 0
        if (state.optBoolean("buffering", false)) return 10
        if (state.optBoolean("playing", false)) return 4
        return if (state.optString("hash").isNotEmpty()) 5 else 0
    }

    private fun playMode(): Int {
        return when (readVoiceState()?.optString("mode")) {
            "single" -> 1
            "shuffle" -> 2
            else -> 0
        }
    }

    private fun applyFavouriteAction(values: List<String>, like: Boolean) {
        val state = readVoiceState() ?: return
        val wanted = values.filter { it.startsWith("kgh:") || it == FAV_FOLDER_ID }
        if (wanted.isEmpty()) return
        val currentHash = state.optString("hash")
        if (currentHash.isEmpty()) return
        if (wanted.none { it == FAV_FOLDER_ID || it == "kgh:" + currentHash }) return
        dispatchCommand(if (like) "LIKE_CURRENT" else "UNLIKE_CURRENT", emptyMap(), false)
    }

    private fun currentSongJson(state: JSONObject, hash: String): JSONObject {
        val mid = "kgh:" + hash
        val song = baseSongJson(mid, mid, state.optString("title"))
        song.put("duration", state.optLong("durationMs", 0L))
        val album = JSONObject()
        album.put("id", "0")
        album.put("title", state.optString("album"))
        album.put("coverUri", "")
        song.put("album", album)
        val singer = JSONObject()
        singer.put("id", "0")
        singer.put("title", state.optString("artist"))
        singer.put("name", state.optString("artist"))
        song.put("singer", singer)
        return song
    }

    private fun folderListBundle(folderType: Int, page: Int): Bundle {
        val bundle = okBundle()
        val folders = JSONArray()
        if (page <= 1) {
            val folder = JSONObject()
            folder.put("id", FAV_FOLDER_ID)
            folder.put("mainTitle", "我喜欢")
            folder.put("subTitle", "")
            folder.put("picUrl", "")
            folder.put("type", if (folderType == 0) 5 else folderType)
            folder.put("isSongFolder", true)
            folders.put(folder)
        }
        bundle.putString("data", folders.toString())
        bundle.putBoolean("hasMore", false)
        return bundle
    }

    private fun songListBundle(page: Int): Bundle {
        val bundle = okBundle()
        val songs = JSONArray()
        if (page <= 1) {
            songs.put(favSongJson())
        }
        bundle.putString("data", songs.toString())
        bundle.putBoolean("hasMore", false)
        return bundle
    }

    private fun baseSongJson(id: String, mid: String, title: String): JSONObject {
        val song = JSONObject()
        song.put("id", id)
        song.put("mid", mid)
        song.put("title", title)
        song.put("type", 0)
        song.put("duration", 0)
        song.put("isOrigin", true)
        song.put("vipState", 0)
        song.put("hasCopyRight", true)
        song.put("isAudition", false)
        song.put("useTry", false)
        song.put("genre", "")
        val album = JSONObject()
        album.put("id", "0")
        album.put("title", "")
        album.put("coverUri", "")
        song.put("album", album)
        val singer = JSONObject()
        singer.put("id", "0")
        singer.put("title", "酷狗音乐")
        song.put("singer", singer)
        return song
    }

    private fun favSongJson(): JSONObject =
        baseSongJson(FAV_FOLDER_ID, FAV_FOLDER_ID, "我喜欢")

    private fun encodeQuery(keyword: String): String {
        val encoded = Base64.encodeToString(
            keyword.toByteArray(Charsets.UTF_8),
            Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING
        )
        return "kgq:" + encoded
    }

    private fun decodeQuery(mid: String): String? {
        if (!mid.startsWith("kgq:")) return mid
        return try {
            val bytes = Base64.decode(mid.removePrefix("kgq:"), Base64.URL_SAFE or Base64.NO_WRAP or Base64.NO_PADDING)
            String(bytes, Charsets.UTF_8)
        } catch (_: Throwable) {
            null
        }
    }

    private fun searchResultJson(keyword: String): String {
        if (keyword.isEmpty()) return "[]"
        val state = readVoiceState()
        val currentHash = state?.optString("hash").orEmpty()
        val currentTitle = state?.optString("title").orEmpty()
        if (state != null && currentHash.isNotEmpty() && currentTitle.isNotEmpty()) {
            val query = normalizeMatch(keyword)
            val title = normalizeMatch(currentTitle)
            val artist = normalizeMatch(state.optString("artist"))
            val queryNoArtist = if (artist.isNotEmpty()) query.replace(artist, "") else query
            val matched = query.isNotEmpty() && title.isNotEmpty() && (
                query == title || query.contains(title) || title.contains(query) ||
                    (queryNoArtist.length >= 3 && (title.contains(queryNoArtist) || queryNoArtist.contains(title.take(6)))) ||
                    (artist.isNotEmpty() && query.contains(artist) && queryNoArtist.isNotEmpty() && title.contains(queryNoArtist.take(6)))
            )
            if (matched) {
                return JSONArray().put(currentSongJson(state, currentHash)).toString()
            }
        }
        val mid = encodeQuery(keyword)
        val song = JSONObject()
        song.put("id", mid)
        song.put("mid", mid)
        song.put("title", keyword)
        song.put("type", 0)
        song.put("duration", 0)
        song.put("origin", true)
        song.put("vipState", 0)
        song.put("hasCopyRight", true)
        song.put("audition", false)
        song.put("useTry", false)
        val album = JSONObject()
        album.put("id", "0")
        album.put("title", "")
        album.put("coverUri", "")
        song.put("album", album)
        val singer = JSONObject()
        singer.put("id", "0")
        singer.put("title", "")
        song.put("singer", singer)
        return JSONArray().put(song).toString()
    }

    /**
     * 小爱指令优先走无界面 Headless JS：锁屏/息屏时不依赖后台弹出 Activity，
     * 直接让 RN 运行 voice-commands 完成搜索、播放并写回状态文件。
     */
    private fun dispatchCommand(action: String, params: Map<String, String>, toast: Boolean) {
        Handler(Looper.getMainLooper()).post {
            try {
                val app = application
                val reactApplication = app as? ReactApplication
                val host = reactApplication?.reactHost
                if (host == null) {
                    Log.w(TAG, "reactHost unavailable, fallback to activity action=" + action)
                    dispatchActivity(action, params, toast)
                    return@post
                }
                val data = Arguments.createMap().apply {
                    putString("action", action)
                    for ((key, value) in params) {
                        if (value.isNotEmpty()) putString(key, value)
                    }
                    putString("ts", System.currentTimeMillis().toString())
                }
                val config = HeadlessJsTaskConfig(TASK_KEY, data, 0L, true)
                val current = host.currentReactContext
                if (current != null && current.hasActiveReactInstance()) {
                    startHeadlessTask(current, config, action, params, toast)
                } else {
                    val listener = object : ReactInstanceEventListener {
                        override fun onReactContextInitialized(context: ReactContext) {
                            host.removeReactInstanceEventListener(this)
                            startHeadlessTask(context, config, action, params, toast)
                        }
                    }
                    host.addReactInstanceEventListener(listener)
                    host.start()
                }
            } catch (t: Throwable) {
                Log.w(TAG, "headless dispatch failed action=" + action, t)
                dispatchActivity(action, params, toast)
            }
        }
    }

    private fun startHeadlessTask(
        context: ReactContext,
        config: HeadlessJsTaskConfig,
        action: String,
        params: Map<String, String>,
        toast: Boolean
    ) {
        try {
            HeadlessJsTaskContext.getInstance(context).startTask(config)
            Log.i(TAG, "headless task started action=" + action)
        } catch (t: Throwable) {
            Log.w(TAG, "startHeadlessTask failed action=" + action, t)
            dispatchActivity(action, params, toast)
        }
    }

    /** 兜底/打开界面：通过深链拉起 VoiceScreen 或主界面。 */
    private fun dispatchActivity(action: String, params: Map<String, String>, toast: Boolean) {
        try {
            val builder = StringBuilder()
            builder.append("action=").append(Uri.encode(action))
            for ((key, value) in params) {
                if (value.isEmpty()) continue
                builder.append('&').append(Uri.encode(key)).append('=').append(Uri.encode(value))
            }
            builder.append("&ts=").append(System.currentTimeMillis())
            val uri = Uri.parse("kugou:///voice?" + builder)
            val intent = Intent(Intent.ACTION_VIEW, uri).apply {
                setPackage(packageName)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            }
            Log.i(TAG, "dispatch " + action + " -> " + uri)
            startActivity(intent)
            if (toast) {
                Handler(Looper.getMainLooper()).post {
                    try {
                        Toast.makeText(applicationContext, "小爱QQ语音: " + action, Toast.LENGTH_SHORT).show()
                    } catch (_: Throwable) {
                    }
                }
            }
        } catch (t: Throwable) {
            Log.w(TAG, "dispatch failed action=" + action, t)
        }
    }

    private fun dumpBundle(bundle: Bundle?): String {
        if (bundle == null) return "null"
        val sb = StringBuilder("{")
        try {
            for (key in bundle.keySet()) {
                val value = try {
                    bundle.get(key)?.toString()
                } catch (_: Throwable) {
                    "?"
                }
                sb.append(key).append('=').append(value).append(", ")
            }
        } catch (_: Throwable) {
        }
        return sb.append('}').toString()
    }

    companion object {
        private const val TAG = "QQVoice"
        private const val FAV_FOLDER_ID = "kgfav"
        private const val TASK_KEY = "KugouVoiceCommand"
        private const val STATE_FILE = "qq-voice-state.json"
        private const val API_DESCRIPTOR = "com.tencent.qqmusic.third.api.contract.IQQMusicApi"
        private const val CALLBACK_DESCRIPTOR = "com.tencent.qqmusic.third.api.contract.IQQMusicApiCallback"
    }
}
`;

function withQQVoiceSources(config) {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const javaRoot = path.join(
        cfg.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'java'
      );
      const serviceDir = path.join(javaRoot, 'com', 'tencent', 'qqmusic', 'third', 'api');
      fs.mkdirSync(serviceDir, { recursive: true });
      fs.writeFileSync(path.join(serviceDir, 'QQMusicApiService.kt'), QQ_VOICE_SERVICE_KT, 'utf8');
      return cfg;
    },
  ]);
}

module.exports = function withQQVoice(config) {
  config = withQQVoiceManifest(config);
  config = withQQVoiceSources(config);
  return config;
};