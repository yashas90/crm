package com.propninja.crm

import android.app.Activity
import android.app.Application
import android.content.Context
import android.os.Bundle
import org.json.JSONArray
import org.json.JSONObject

/**
 * Bounded native lifecycle notes. Event names only — no customer data.
 */
object StabilityLifecycle {
    private const val PREFS = "propninja_stability"
    private const val KEY = "lifecycle"
    private const val MAX = 40

    fun install(app: Application) {
        record(app, "native-process-start")
        app.registerActivityLifecycleCallbacks(
            object : Application.ActivityLifecycleCallbacks {
                override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {
                    record(app, "activity-create")
                }

                override fun onActivityDestroyed(activity: Activity) {
                    record(app, "activity-destroy")
                }

                override fun onActivityStarted(activity: Activity) = Unit

                override fun onActivityResumed(activity: Activity) = Unit

                override fun onActivityPaused(activity: Activity) = Unit

                override fun onActivityStopped(activity: Activity) = Unit

                override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) = Unit
            },
        )
    }

    fun read(context: Context): JSONArray {
        return try {
            JSONArray(context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "[]"))
        } catch (_: Exception) {
            JSONArray()
        }
    }

    private fun record(context: Context, event: String) {
        try {
            val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val existing = JSONArray(prefs.getString(KEY, "[]"))
            val row = JSONObject()
            row.put("at", System.currentTimeMillis())
            row.put("event", event)
            existing.put(row)
            val capped = JSONArray()
            val start = maxOf(0, existing.length() - MAX)
            for (index in start until existing.length()) {
                capped.put(existing.getJSONObject(index))
            }
            prefs.edit().putString(KEY, capped.toString()).apply()
        } catch (_: Exception) {
        }
    }
}
