package com.tencent.freemusic.qqcookie

import android.webkit.CookieManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class QQCookieModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("QQCookie")

    AsyncFunction("getCookie") { url: String ->
      CookieManager.getInstance().getCookie(url) ?: ""
    }

    AsyncFunction("clearCookies") {
      CookieManager.getInstance().removeAllCookies(null)
      CookieManager.getInstance().flush()
    }
  }
}
