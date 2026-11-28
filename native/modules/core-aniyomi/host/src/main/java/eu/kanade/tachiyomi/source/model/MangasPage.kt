// Herkunft: Aniyomi source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/source/model/MangasPage.kt, Commit 97414446b8a95994c72dd33c41c971a89d4d25b8
// Lizenz: Apache-2.0 (licenses/aniyomi-LICENSE.txt)
package eu.kanade.tachiyomi.source.model

data class MangasPage(val mangas: List<SManga>, val hasNextPage: Boolean)
