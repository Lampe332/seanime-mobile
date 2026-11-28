// geschrieben nach: Aniyomi-Plan 10.4 Phase 2 (decodeStore); Modell nach Aniyomi
// data/src/main/java/mihon/data/extension/anime/model/NetworkAnimeExtensionStore.kt
@file:OptIn(ExperimentalSerializationApi::class)

package com.seanime.coreaniyomi.host

import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.Serializable
import kotlinx.serialization.decodeFromByteArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject
import kotlinx.serialization.protobuf.ProtoBuf
import kotlinx.serialization.protobuf.ProtoNumber
import okio.ByteString.Companion.decodeBase64

@Serializable
data class WireDecodeStoreArgs(val data: String)

/** Decodes the protobuf store of a repo (new format) into the JSON that repos.ts reads. */
object StoreDecoder {
    @Serializable
    data class Store(
        @ProtoNumber(1) val name: String,
        @ProtoNumber(2) val badgeLabel: String,
        @ProtoNumber(3) val signingKey: String,
        @ProtoNumber(4) val contact: Contact,
        @ProtoNumber(101) val extensionList: ExtensionList? = null,
        @ProtoNumber(102) val extensionListUrl: String? = null,
    )

    @Serializable
    data class Contact(
        @ProtoNumber(1) val website: String,
        @ProtoNumber(2) val discord: String? = null,
    )

    @Serializable
    data class ExtensionList(@ProtoNumber(1) val extensions: List<Extension>)

    @Serializable
    data class Extension(
        @ProtoNumber(1) val name: String,
        @ProtoNumber(2) val packageName: String,
        @ProtoNumber(3) val resources: Resources,
        @ProtoNumber(4) val extensionLib: String,
        @ProtoNumber(5) val versionCode: Long,
        @ProtoNumber(6) val versionName: String,
        @ProtoNumber(7) val contentWarning: ContentWarning,
        @ProtoNumber(8) val isTorrent: Boolean = false,
        @ProtoNumber(9) val sources: List<Source>,
    )

    @Serializable
    data class Resources(
        @ProtoNumber(1) val apkUrl: String,
        @ProtoNumber(2) val iconUrl: String,
    )

    @Serializable
    data class Source(
        @ProtoNumber(1) val id: Long,
        @ProtoNumber(2) val name: String,
        @ProtoNumber(3) val language: String,
        @ProtoNumber(4) val homeUrl: String = "",
        @ProtoNumber(5) val mirrorUrls: List<String> = emptyList(),
        @ProtoNumber(6) val message: String? = null,
    )

    @Suppress("unused")
    enum class ContentWarning {
        @ProtoNumber(0) UNSPECIFIED,
        @ProtoNumber(1) SAFE,
        @ProtoNumber(2) MIXED,
        @ProtoNumber(3) NSFW,
    }

    /** args: {data: base64 of the unpacked protobuf bytes}; answer: store JSON, or {extensions:[...]} for a bare list. */
    fun decode(argsJson: String): String {
        val args = runCatching { HostRuntime.json.decodeFromString<WireDecodeStoreArgs>(argsJson) }
            .getOrElse { throw HostFailure("incompatible", "decodeStore: Argument data fehlt") }
        val bytes = args.data.trim().decodeBase64()?.toByteArray()
            ?: throw HostFailure("incompatible", "decodeStore: kein gültiges Base64")
        val out = runCatching { wire(ProtoBuf.decodeFromByteArray<Store>(bytes)) }
            .recoverCatching { wire(ProtoBuf.decodeFromByteArray<ExtensionList>(bytes)) }
            .getOrElse { throw HostFailure("incompatible", "decodeStore: unbekanntes Store-Format (${it.message ?: it.javaClass.simpleName})") }
        return out.toString()
    }

    private fun wire(store: Store): JsonObject = buildJsonObject {
        put("name", store.name)
        put("badgeLabel", store.badgeLabel)
        put("signingKey", store.signingKey)
        putJsonObject("contact") {
            put("website", store.contact.website)
            store.contact.discord?.let { put("discord", it) }
        }
        store.extensionList?.let { put("extensionList", wire(it)) }
        store.extensionListUrl?.let { put("extensionListUrl", it) }
    }

    private fun wire(list: ExtensionList): JsonObject = buildJsonObject {
        put(
            "extensions",
            buildJsonArray {
                list.extensions.forEach { ext ->
                    add(
                        buildJsonObject {
                            put("name", ext.name)
                            put("packageName", ext.packageName)
                            putJsonObject("resources") {
                                put("apkUrl", ext.resources.apkUrl)
                                put("iconUrl", ext.resources.iconUrl)
                            }
                            put("extensionLib", ext.extensionLib)
                            put("versionCode", ext.versionCode)
                            put("versionName", ext.versionName)
                            put("contentWarning", ext.contentWarning.name)
                            put("isTorrent", ext.isTorrent)
                            put(
                                "sources",
                                buildJsonArray {
                                    ext.sources.forEach { src ->
                                        add(
                                            buildJsonObject {
                                                put("id", src.id.toString())
                                                put("name", src.name)
                                                put("language", src.language)
                                                put("homeUrl", src.homeUrl)
                                            },
                                        )
                                    }
                                },
                            )
                        },
                    )
                }
            },
        )
    }
}
