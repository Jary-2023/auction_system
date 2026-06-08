package com.auctionsystem.webview

import android.content.Context

class AppPreferences(context: Context) {
    private val preferences = context.getSharedPreferences("auction_webview_app", Context.MODE_PRIVATE)

    fun getBaseUrl(): String {
        return preferences.getString(KEY_BASE_URL, BuildConfig.DEFAULT_BASE_URL) ?: BuildConfig.DEFAULT_BASE_URL
    }

    fun saveBaseUrl(value: String) {
        preferences.edit().putString(KEY_BASE_URL, value).apply()
    }

    companion object {
        private const val KEY_BASE_URL = "base_url"
    }
}
