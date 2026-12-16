package com.propninja.crm

import android.app.ActivityManager
import android.app.ApplicationExitInfo
import android.content.Context
import android.os.Build
import android.os.Process
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/**
 * Reads process id and ApplicationExitInfo. Reasons only — no customer data.
 */
class StabilityModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName() = "StabilityModule"

    @ReactMethod
    fun getStartupFacts(promise: Promise) {
        val map = Arguments.createMap()
        map.putInt("pid", Process.myPid())
        map.putInt("sdk", Build.VERSION.SDK_INT)
        val exits = Arguments.createArray()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            try {
                val manager = reactContext.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
                val reasons = manager.getHistoricalProcessExitReasons(reactContext.packageName, 0, 5)
                for (info in reasons) {
                    val row = Arguments.createMap()
                    row.putString("reason", reasonName(info.reason))
                    row.putDouble("at", info.timestamp.toDouble())
                    row.putInt("importance", info.importance)
                    row.putDouble("pssKb", info.pss / 1024.0)
                    exits.pushMap(row)
                }
            } catch (_: Exception) {
            }
        }
        map.putArray("exits", exits)
        val lifecycle = Arguments.createArray()
        val stored = StabilityLifecycle.read(reactContext)
        for (index in 0 until stored.length()) {
            val item = stored.optJSONObject(index) ?: continue
            val event = item.optString("event")
            if (
                event != "native-process-start" &&
                event != "activity-create" &&
                event != "activity-destroy"
            ) {
                continue
            }
            val row = Arguments.createMap()
            row.putString("event", event)
            row.putDouble("at", item.optLong("at").toDouble())
            lifecycle.pushMap(row)
        }
        map.putArray("lifecycle", lifecycle)
        promise.resolve(map)
    }

    private fun reasonName(reason: Int): String {
        return when (reason) {
            ApplicationExitInfo.REASON_EXIT_SELF -> "EXIT_SELF"
            ApplicationExitInfo.REASON_SIGNALED -> "SIGNALED"
            ApplicationExitInfo.REASON_LOW_MEMORY -> "LOW_MEMORY"
            ApplicationExitInfo.REASON_CRASH -> "CRASH"
            ApplicationExitInfo.REASON_CRASH_NATIVE -> "CRASH_NATIVE"
            ApplicationExitInfo.REASON_ANR -> "ANR"
            ApplicationExitInfo.REASON_INITIALIZATION_FAILURE -> "INIT_FAILURE"
            ApplicationExitInfo.REASON_PERMISSION_CHANGE -> "PERMISSION_CHANGE"
            ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE -> "EXCESSIVE_RESOURCE"
            ApplicationExitInfo.REASON_USER_REQUESTED -> "USER_REQUESTED"
            ApplicationExitInfo.REASON_USER_STOPPED -> "USER_STOPPED"
            ApplicationExitInfo.REASON_DEPENDENCY_DIED -> "DEPENDENCY_DIED"
            ApplicationExitInfo.REASON_OTHER -> "OTHER"
            ApplicationExitInfo.REASON_FREEZER -> "FREEZER"
            ApplicationExitInfo.REASON_PACKAGE_STATE_CHANGE -> "PACKAGE_STATE"
            ApplicationExitInfo.REASON_PACKAGE_UPDATED -> "PACKAGE_UPDATED"
            else -> "UNKNOWN"
        }
    }
}
