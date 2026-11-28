// Herkunft: Aniyomi source-api/src/commonMain/kotlin/eu/kanade/tachiyomi/animesource/model/AnimeRelation.kt, Commit 97414446b8a95994c72dd33c41c971a89d4d25b8
// Lizenz: Apache-2.0 (licenses/aniyomi-LICENSE.txt)
package eu.kanade.tachiyomi.animesource.model

/**
 * A named group of anime, that are related to a specific anime entry
 *
 * @since extensions-lib 17
 */
class AnimeRelation(
    val name: String,
    val animes: List<SAnime>,
)
