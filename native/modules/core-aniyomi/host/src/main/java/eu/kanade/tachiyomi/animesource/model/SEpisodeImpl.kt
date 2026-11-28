// Herkunft: Aniyomi source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/animesource/model/SEpisodeImpl.kt, Commit 97414446b8a95994c72dd33c41c971a89d4d25b8
// Lizenz: Apache-2.0 (licenses/aniyomi-LICENSE.txt)
@file:Suppress("PropertyName")

package eu.kanade.tachiyomi.animesource.model

import kotlinx.serialization.json.JsonObject
import mihon.core.common.extensions.EMPTY

class SEpisodeImpl : SEpisode {

    override lateinit var url: String

    override lateinit var name: String

    override var episode_number: Float = -1f

    override var fillermark: Boolean = false

    override var scanlator: String? = null

    override var date_upload: Long = 0

    override var summary: String? = null

    override var preview_url: String? = null

    override var memo: JsonObject = JsonObject.EMPTY
}
