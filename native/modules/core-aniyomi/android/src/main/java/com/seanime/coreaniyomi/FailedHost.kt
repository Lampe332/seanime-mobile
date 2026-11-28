// geschrieben nach: Aniyomi-Plan 10.1 (Fehlerart "host"); keine Vorlage
package com.seanime.coreaniyomi

import org.json.JSONObject

/** Stands in for the host when the host dex is missing or cannot be loaded: every request fails with kind "host". */
class FailedHost(private val reason: String) : IAniyomiHost.Stub() {
    override fun load(apkPath: String?, expectedPkg: String?, pinnedFingerprint: String?): String = failure(KIND, reason)

    override fun call(callId: String, sourceId: String?, method: String?, argsJson: String?, cb: IAniyomiCallback?) {
        cb?.failed(callId, KIND, reason)
    }

    override fun cancel(callId: String?) = Unit

    override fun unload(pkg: String?) = Unit

    companion object {
        const val KIND = "host"

        /** The answer of `load` when it failed (a successful one is the JSON list of sources) */
        fun failure(kind: String, message: String): String = JSONObject().put("kind", kind).put("message", message).toString()
    }
}
