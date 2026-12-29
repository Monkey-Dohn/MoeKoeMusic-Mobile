/**
 * 移植酷我音乐的小爱语音接入协议（仅自用）：
 *  - 包名为 cn.kuwo.player 时，小爱会按官方酷我组件名发 kwmusicauto 指令；
 *  - 我们注册同名的 exported ProviderService / KwProviderService / KwApiService
 *    以及 EntryActivity 别名，接收指令后统一转成 kugou://voice?... 深链交给 JS 处理。
 */
const { withAndroidManifest, withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

const KW_ACTIONS = [
  'cn.kuwo.kwmusicauto.action.STARTAPP',
  'cn.kuwo.kwmusicauto.action.PLAY_MUSIC',
  'cn.kuwo.kwmusicauto.action.PREFETCH_MUSIC',
  'cn.kuwo.kwmusicauto.action.PLAY_INSERT_MUSIC',
  'cn.kuwo.kwmusicauto.action.PLAY_ALL_MUSIC',
  'cn.kuwo.kwmusicauto.action.PLAY_COMMON_MUSIC_LIST',
  'cn.kuwo.kwmusicauto.action.PLAY_RADIO',
  'cn.kuwo.kwmusicauto.action.SETTING',
  'cn.kuwo.kwmusicauto.action.SEARCH_MUSIC',
  'cn.kuwo.kwmusicauto.action.ENTER',
  'cn.kuwo.kwmusicauto.action.EXIT',
  'cn.kuwo.kwmusicauto.action.EXITAPP',
  'cn.kuwo.kwmusicauto.action.FAV_MUSIC',
  'cn.kuwo.kwmusicauto.action.MEDIA_BUTTON',
  'cn.kuwo.kwmusicauto.action.OPEN_DESKLYRIC',
  'cn.kuwo.kwmusicauto.action.CLOSE_DESKLYRIC',
];

const DEFAULT = { $: { 'android:name': 'android.intent.category.DEFAULT' } };
const BROWSABLE = { $: { 'android:name': 'android.intent.category.BROWSABLE' } };

function actionsFilter(actions, priority) {
  return {
    $: priority ? { 'android:priority': String(priority) } : undefined,
    action: actions.map((name) => ({ $: { 'android:name': name } })),
  };
}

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

function withKuwoVoiceManifest(config) {
  return withAndroidManifest(config, (cfg) => {
    const manifest = cfg.modResults.manifest;
    const application = manifest.application && manifest.application[0];
    if (!application) {
      return cfg;
    }

    const services = ensureArray(application, 'service');
    upsertChild(services, {
      $: {
        'android:name': 'cn.kuwo.service.remote.ProviderService',
        'android:exported': 'true',
        'android:stopWithTask': 'false',
        'android:foregroundServiceType': 'mediaPlayback',
      },
      'intent-filter': [actionsFilter(KW_ACTIONS, 1000)],
    });
    upsertChild(services, {
      $: {
        'android:name': 'cn.kuwo.service.remote.KwProviderService',
        'android:exported': 'true',
        'android:stopWithTask': 'false',
        'android:foregroundServiceType': 'mediaPlayback',
      },
      'intent-filter': [
        actionsFilter(
          ['cn.kuwo.service.remote.KwProviderService', ...KW_ACTIONS],
          1000
        ),
      ],
    });
    upsertChild(services, {
      $: {
        'android:name': 'cn.kuwo.service.remote.KwApiService',
        'android:exported': 'true',
        'android:stopWithTask': 'false',
        'android:foregroundServiceType': 'mediaPlayback',
      },
      'intent-filter': [
        actionsFilter(['cn.kuwo.service.remote.KwApiService', ...KW_ACTIONS], 1000),
      ],
    });

    const receivers = ensureArray(application, 'receiver');
    upsertChild(receivers, {
      $: {
        'android:name': 'cn.kuwo.player.voice.VoiceCommandReceiver',
        'android:exported': 'true',
      },
      'intent-filter': [
        actionsFilter([...KW_ACTIONS, 'android.intent.action.MEDIA_BUTTON'], 1000),
      ],
    });

    // 官方酷我的入口 Activity 名，供小爱用显式组件启动时也能落到我们的 MainActivity
    const aliases = ensureArray(application, 'activity-alias');
    upsertChild(aliases, {
      $: {
        'android:name': 'cn.kuwo.player.activities.EntryActivity',
        'android:targetActivity': '.MainActivity',
        'android:exported': 'true',
      },
      'intent-filter': [
        {
          action: KW_ACTIONS.map((name) => ({ $: { 'android:name': name } })),
          category: [DEFAULT],
        },
        {
          action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
          category: [DEFAULT, BROWSABLE],
          data: [
            'kwmusic',
            'kwflow',
            'kwapp',
            'jxmboxapp',
            'kwsdk',
            'kwnavi',
            'kwpaymusic',
            'kwurl',
            'kwunionlogin',
          ].map((scheme) => ({ $: { 'android:scheme': scheme } })),
        },
      ],
    });

    return cfg;
  });
}

const KUWO_SERVICES_KT = `package cn.kuwo.service.remote

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.net.Uri
import android.os.Binder
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.util.Log
import android.view.KeyEvent

/**
 * 小爱同学按官方酷我的协议把语音指令发给同名 Service（kwmusicauto action + 普通 extras）。
 * 这里统一转成 kugou://voice?... 深链启动 App，由 JS 侧 /voice 页面执行搜索播放/收藏/暂停切歌。
 */
object VoiceCommands {
    private const val TAG = "KuwoVoice"
    private const val CHANNEL_ID = "kuwo_voice"
    private const val NOTIF_ID = 0x4B57
    private var dynamicReceiver: BroadcastReceiver? = null

    fun ensureChannel(ctx: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (nm.getNotificationChannel(CHANNEL_ID) == null) {
                val channel = NotificationChannel(CHANNEL_ID, "语音指令", NotificationManager.IMPORTANCE_LOW)
                channel.setShowBadge(false)
                channel.setSound(null, null)
                channel.enableVibration(false)
                nm.createNotificationChannel(channel)
            }
        }
    }

    fun startForegroundSafe(service: Service) {
        try {
            ensureChannel(service)
            val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Notification.Builder(service, CHANNEL_ID)
            } else {
                @Suppress("DEPRECATION")
                Notification.Builder(service)
            }
            val notification = builder
                .setSmallIcon(android.R.drawable.ic_media_play)
                .setContentTitle("酷狗音乐")
                .setContentText("正在处理语音指令")
                .setOngoing(true)
                .build()
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                service.startForeground(NOTIF_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
            } else {
                service.startForeground(NOTIF_ID, notification)
            }
        } catch (t: Throwable) {
            Log.w(TAG, "startForeground failed", t)
        }
    }

    @Synchronized
    fun ensureDynamicReceiver(context: Context) {
        if (dynamicReceiver != null) return
        try {
            val receiver = object : BroadcastReceiver() {
                override fun onReceive(ctx: Context, intent: Intent?) {
                    dispatch(ctx, intent)
                }
            }
            val filter = IntentFilter().apply {
                addAction("cn.kuwo.kwmusicauto.action.FAV_MUSIC")
                addAction("cn.kuwo.kwmusicauto.action.MEDIA_BUTTON")
                addAction("cn.kuwo.kwmusicauto.action.OPEN_DESKLYRIC")
                addAction("cn.kuwo.kwmusicauto.action.CLOSE_DESKLYRIC")
                addAction("cn.kuwo.kwmusicauto.action.EXITAPP")
                addAction("android.intent.action.MEDIA_BUTTON")
            }
            if (Build.VERSION.SDK_INT >= 33) {
                context.registerReceiver(receiver, filter, Context.RECEIVER_EXPORTED)
            } else {
                context.registerReceiver(receiver, filter)
            }
            dynamicReceiver = receiver
        } catch (t: Throwable) {
            Log.w(TAG, "registerReceiver failed", t)
        }
    }

    fun dispatch(context: Context, intent: Intent?) {
        if (intent == null) return
        val action = intent.action ?: return
        try {
            val extras = intent.extras
            val query = StringBuilder()
            fun addParam(k: String, v: String) {
                if (v.isEmpty()) return
                if (query.isNotEmpty()) query.append('&')
                query.append(Uri.encode(k)).append('=').append(Uri.encode(v))
            }
            addParam("action", action)
            if (extras != null) {
                for (key in extras.keySet()) {
                    if (key.startsWith("android.intent.extra.")) continue
                    val value = try { extras.get(key) } catch (t: Throwable) { null } ?: continue
                    if (value is String || value is Number || value is Boolean || value is CharSequence) {
                        addParam(key, value.toString())
                    }
                }
                val keyEvent: KeyEvent? = if (Build.VERSION.SDK_INT >= 33) {
                    extras.getParcelable("android.intent.extra.KEY_EVENT", KeyEvent::class.java)
                } else {
                    @Suppress("DEPRECATION")
                    extras.getParcelable("android.intent.extra.KEY_EVENT")
                }
                if (keyEvent != null) {
                    addParam("keyCode", keyEvent.keyCode.toString())
                }
            }
            addParam("ts", System.currentTimeMillis().toString())
            val uri = Uri.parse("kugou:///voice?" + query.toString())
            Log.d(TAG, "dispatch " + action + " -> " + uri)
            val view = Intent(Intent.ACTION_VIEW, uri).apply {
                setPackage(context.packageName)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            }
            context.startActivity(view)
        } catch (t: Throwable) {
            Log.w(TAG, "dispatch failed", t)
        }
    }

    fun stopForegroundSafe(service: Service) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                service.stopForeground(Service.STOP_FOREGROUND_REMOVE)
            } else {
                @Suppress("DEPRECATION")
                service.stopForeground(true)
            }
        } catch (t: Throwable) {
            Log.w(TAG, "stopForeground failed", t)
        }
    }
}

class ProviderService : Service() {
    override fun onCreate() {
        super.onCreate()
        VoiceCommands.ensureDynamicReceiver(this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        VoiceCommands.startForegroundSafe(this)
        VoiceCommands.dispatch(this, intent)
        Handler(Looper.getMainLooper()).postDelayed({
            VoiceCommands.stopForegroundSafe(this)
            stopSelf(startId)
        }, 1800)
        return START_NOT_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null
}

class KwProviderService : Service() {
    private val binder = Binder()

    override fun onCreate() {
        super.onCreate()
        VoiceCommands.ensureDynamicReceiver(this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        VoiceCommands.startForegroundSafe(this)
        VoiceCommands.dispatch(this, intent)
        Handler(Looper.getMainLooper()).postDelayed({
            VoiceCommands.stopForegroundSafe(this)
            stopSelf(startId)
        }, 1800)
        return START_NOT_STICKY
    }

    override fun onBind(intent: Intent?): IBinder = binder
}

class KwApiService : Service() {
    private val binder = Binder()

    override fun onCreate() {
        super.onCreate()
        VoiceCommands.ensureDynamicReceiver(this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        VoiceCommands.startForegroundSafe(this)
        VoiceCommands.dispatch(this, intent)
        Handler(Looper.getMainLooper()).postDelayed({
            VoiceCommands.stopForegroundSafe(this)
            stopSelf(startId)
        }, 1800)
        return START_NOT_STICKY
    }

    override fun onBind(intent: Intent?): IBinder = binder
}
`;

const VOICE_RECEIVER_KT = `package cn.kuwo.player.voice

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import cn.kuwo.service.remote.VoiceCommands

class VoiceCommandReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        VoiceCommands.dispatch(context, intent)
    }
}
`;

function withKuwoVoiceSources(config) {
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
      const serviceDir = path.join(javaRoot, 'cn', 'kuwo', 'service', 'remote');
      const receiverDir = path.join(javaRoot, 'cn', 'kuwo', 'player', 'voice');
      fs.mkdirSync(serviceDir, { recursive: true });
      fs.mkdirSync(receiverDir, { recursive: true });
      fs.writeFileSync(path.join(serviceDir, 'ProviderService.kt'), KUWO_SERVICES_KT, 'utf8');
      fs.writeFileSync(path.join(receiverDir, 'VoiceCommandReceiver.kt'), VOICE_RECEIVER_KT, 'utf8');
      return cfg;
    },
  ]);
}

module.exports = function withKuwoVoice(config) {
  config = withKuwoVoiceManifest(config);
  config = withKuwoVoiceSources(config);
  return config;
};