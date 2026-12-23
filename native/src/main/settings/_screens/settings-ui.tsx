import { headSlots } from "@/components/shared/page-head"
import { usePart } from "@/lib/theme/use-ui-settings"
import { type Translate, useAppLanguage } from "@/lib/app-language"
import { APP_VARIANT_NAME } from "@/lib/app-variant"
import { ANIME_COLLECTION_SORTING_OPTIONS, CONTINUE_WATCHING_SORTING_OPTIONS, MANGA_COLLECTION_SORTING_OPTIONS } from "@/lib/helpers/filtering"
import { __navigationPreloadModeAtom, type NavigationPreloadMode } from "@/lib/navigation-preload-settings"
import { THEME_DEFAULT_VALUES } from "@/lib/theme/theme-hooks"
import { useIsSimulatedUser } from "@/main/_hooks/use-server-status"
import {
    SelectRow,
    LocalSwitch,
    SettingsGroup,
    SwatchRow,
    TextSettingRow,
    ThemeSwitch,
    useSaveTheme,
    useSettingValue,
    useThemeValue,
    ImageChoiceRow,
    type ImageChoice,
    LinkRow,
} from "@/main/settings/_components/settings-kit"
import { useRouter } from "@/lib/navigation"
import { toast } from "@/components/ui/toast/toast-store"
import { BANNER_PRESET_ASSETS, BANNER_PRESETS } from "@/lib/theme/banner-presets"
import { BANNER_PRESET_PREFIX, resolveBanner } from "@/lib/theme/home-banner"
import { pickBannerPhoto, removeBannerPhotos } from "@/lib/theme/home-banner-photo"
import Ban from "lucide-react-native/icons/ban"
import ImagePlus from "lucide-react-native/icons/image-plus"
import { opacityOptions } from "@/main/settings/_lib/settings-phone"
import { startAnimationAtom, startSoundAtom } from "@/lib/start-intro/start-intro-setting"
import { showNavigationBarAtom, showStatusBarAtom } from "@/lib/status-bar-setting"
import { cardSizeAtom } from "@/lib/card-size-setting"
import type { CardSize } from "@/components/shared/cover-layout"
import { useAtom, useAtomValue } from "jotai"
import React from "react"
import { accentColorAtom, amoledAtom, usePalette } from "@/lib/theme/appearance"
import { ACCENT_IDS, buildPalette, customColor, DEFAULT_ACCENT, isAccentId } from "@/lib/theme/palette"
import { FIRST_SNOW_ACCENT, firstSnowUnlockedAtom } from "@/lib/theme/first-snow"
import { STARDUST_ACCENT, stardustUnlockedAtom } from "@/lib/theme/stardust"
import { CustomAccentSheet } from "@/main/settings/_components/custom-accent-sheet"
import { colorModeAtom, type ColorMode } from "@/lib/theme/ui-settings"
import { View, type ViewProps } from "react-native"
import { parseISO } from "date-fns/parseISO"
import { formatDate } from "@/lib/i18n/format"
import { useToday } from "@/lib/use-clock"
import { nextWinterDay, winterSnowAtom, winterTestDayAtom } from "@/lib/winter/winter-season"

/** The banner tile that opens the photo picker (never stored: the pick is stored as "file:<name>") */
const PHOTO = "photo"

/*
 * Appearance (settings-phone-ui.tsx). Only what the native screens read is here (as the settings audit asked: no switch
 * without effect). Waiting for their reader (Karte §9, E2 2.12): custom colours beyond the accent presets,
 * background image (no native CustomBackgroundImage yet), classic episode cards, blur effects, and on tablets episode
 * summaries / file names. Custom CSS has no meaning without a
 * WebView (🗑️). Removed in the audit and not coming back: blurred background on anime pages, the banner on tablets, episode
 * summaries / file names on phones.
 */

/** German names of the sorting options (the shared lists only carry English ones). */
const SORTING_DE: Record<string, string> = {
    "Aired recently": "Kürzlich ausgestrahlt",
    "Aired oldest": "Am frühesten ausgestrahlt",
    "Aired recently and not up-to-date": "Zuletzt ausgestrahlt, nicht aktuell",
    "Aired oldest and not up-to-date": "Am frühesten ausgestrahlt, nicht aktuell",
    "Highest episode number": "Höchste Folgennummer",
    "Lowest episode number": "Niedrigste Folgennummer",
    "Most unwatched episodes": "Meiste ungesehene Folgen",
    "Least unwatched episodes": "Wenigste ungesehene Folgen",
    "Most unread chapters": "Meiste ungelesene Kapitel",
    "Least unread chapters": "Wenigste ungelesene Kapitel",
    "Highest score": "Höchste eigene Bewertung",
    "Lowest score": "Niedrigste eigene Bewertung",
    "Highest audience score": "Höchste Wertung",
    "Lowest audience score": "Niedrigste Wertung",
    "Highest progress": "Höchster Fortschritt",
    "Lowest progress": "Geringster Fortschritt",
    "Started recently": "Zuletzt begonnen",
    "Oldest start date": "Am frühesten begonnen",
    "Released recently": "Zuletzt erschienen",
    "Oldest release": "Am frühesten erschienen",
    "Most recent watch": "Zuletzt geschaut",
    "Least recent watch": "Am längsten nicht geschaut",
    "Title": "Titel (A–Z)",
    "Title (Z-A)": "Titel (Z–A)",
    "Date added (newest first)": "Zuletzt hinzugefügt",
    "Last updated": "Zuletzt geändert",
}

export function SettingsUISection({ t, tablet }: { t: Translate, tablet: boolean }) {
    // R19 (V9): the layout kit lives in Settings › UI only; Appearance links there instead of showing it a second time
    const router = useRouter()
    // only Home's classic phone head shows the banner picture (E1-3): no choice without an effect
    const newHead = headSlots(usePart("headers")).floating
    const bannerWorks = !tablet && !newHead
    return <>
        <SettingsGroup title={t("Layout", "Layout")}>
            <LinkRow label={t("Layout, glass and motion", "Layout, Glas und Bewegung")}
                note={t("Style, parts and Liquid Glass are in Settings › UI.", "Stil, Teile und Liquid Glass findest du unter Einstellungen › UI.")}
                onPress={() => router.push("/settings?tab=interface")} />
        </SettingsGroup>
        {<>
        <ColorsGroup t={t} />
        {bannerWorks && <BannerGroup t={t} />}
        <SortingGroup t={t} />
        <SettingsGroup title={t("Cards and episodes", "Karten und Folgen")}>
            <CardSizeRow t={t} />
            <ThemeSwitch field="showAnimeUnwatchedCount" label={t("Unwatched episodes on anime cards", "Ungesehene Folgen auf Anime-Karten")}
                note={t("A small number on the cover shows how many aired episodes you have not watched yet.",
                    "Eine kleine Zahl auf dem Cover zeigt, wie viele ausgestrahlte Folgen du noch nicht gesehen hast.")} />
            <ThemeSwitch field="showMangaUnreadCount" label={t("Unread chapters on manga cards", "Ungelesene Kapitel auf Manga-Karten")}
                note={t("A small number on the cover shows how many chapters you have not read yet.",
                    "Eine kleine Zahl auf dem Cover zeigt, wie viele Kapitel du noch nicht gelesen hast.")} />
            <ThemeSwitch field="groupSeriesInLists" label={t("Group series", "Serien gruppieren")}
                note={t("In My lists, the seasons, films and OVAs of one series share one card. Tap it to see every part and your average score.",
                    "Unter „Meine Listen“ teilen sich Staffeln, Filme und OVAs einer Serie eine Karte. Tippe darauf, um alle Teile und deinen Durchschnitt zu sehen.")} />
        </SettingsGroup>
        {/* 4.5.1 (Nick): the spoiler protection lives with the look of the episodes (was under App, where it was not found) */}
        <SpoilerGroup t={t} />
        <CarouselGroup t={t} />
        <PreloadGroup t={t} />
        <ScreenGroup t={t} />
        </>}
    </>
}

/**
 * The banner behind the Home title (home-mobile-header.tsx), phones only: the tablet never shows a banner, so its fields
 * are left out there (settings audit afef206).
 */
function BannerGroup({ t }: { t: Translate }) {
    const save = useSaveTheme()
    const banner = useThemeValue("libraryScreenCustomBannerImage")
    const position = useThemeValue("libraryScreenCustomBannerPosition")
    const opacity = useThemeValue("libraryScreenCustomBannerOpacity")
    // A photo of another device (synced value, no file here) counts as none, as Home shows it
    const shown = resolveBanner(banner, BANNER_PRESET_ASSETS)
    const own = shown && shown.kind !== "preset" ? shown.uri : undefined
    const current = shown?.kind === "preset" ? BANNER_PRESET_PREFIX + shown.id : own ? PHOTO : ""
    // An opacity never set is stored as 0, which would draw the new image invisibly: it gets the default with the image
    const visible = opacity > 0 ? {} : { libraryScreenCustomBannerOpacity: THEME_DEFAULT_VALUES.libraryScreenCustomBannerOpacity }

    const choose = async (value: string) => {
        if (value !== PHOTO) {
            // the own photo goes once something else is stored (kept while saving fails)
            if (await save({ libraryScreenCustomBannerImage: value, ...(value ? visible : {}) })) removeBannerPhotos()
            return
        }
        try {
            const photo = await pickBannerPhoto()
            if (photo) await save({ libraryScreenCustomBannerImage: photo, ...visible })
        } catch {
            toast.error(t("This photo could not be used. Try another one.", "Dieses Foto ließ sich nicht verwenden. Versuch ein anderes."))
        }
    }

    const options: ImageChoice[] = [
        ...BANNER_PRESETS.map(preset => ({ value: BANNER_PRESET_PREFIX + preset.id, label: t(preset.en, preset.de), source: preset.asset })),
        own
            ? { value: PHOTO, label: t("Your photo", "Dein Foto"), caption: t("Choose another", "Anderes wählen"), icon: ImagePlus, source: own, again: true }
            : { value: PHOTO, label: t("Choose from photos", "Aus Fotos wählen"), caption: t("Choose from photos", "Aus Fotos wählen"), icon: ImagePlus, again: true },
        { value: "", label: t("None", "Keins"), caption: t("None", "Keins"), icon: Ban },
    ]

    return <SettingsGroup title={t("Banner", "Banner")}>
        <ImageChoiceRow label={t("Banner image", "Bannerbild")} value={current} options={options} onChange={value => void choose(value)}
            note={t("Shown behind the title on Home. The pictures look the same on all your devices. Your own photo stays on this one.",
                "Erscheint hinter dem Titel auf der Startseite. Die Vorlagen sind auf all deinen Geräten gleich. Dein eigenes Foto bleibt auf diesem.")} />
        {!!shown && <>
            <TextSettingRow label={t("Banner position", "Bannerausschnitt")} value={position} empty="50% 50%" placeholder="50% 50%"
                note={t("Which part of the image shows, as \"horizontal vertical\", e.g. 50% 20%.", "Welcher Teil des Bilds zu sehen ist, als „waagrecht senkrecht“, z. B. 50% 20%.")}
                onApply={value => void save({ libraryScreenCustomBannerPosition: value.trim() })} />
            <SelectRow label={t("Banner opacity", "Deckkraft des Banners")} value={String(opacity)} options={opacityOptions(opacity)}
                note={t("How strongly the image shows behind the title. Lower keeps the title easier to read.",
                    "Wie stark das Bild hinter dem Titel zu sehen ist. Weniger macht den Titel besser lesbar.")}
                defaultValue={String(THEME_DEFAULT_VALUES.libraryScreenCustomBannerOpacity)}
                onChange={value => void save({ libraryScreenCustomBannerOpacity: Number(value) })} />
        </>}
    </SettingsGroup>
}

function SortingGroup({ t }: { t: Translate }) {
    const save = useSaveTheme()
    const continueWatching = useThemeValue("continueWatchingDefaultSorting")
    const animeLibrary = useThemeValue("animeLibraryCollectionDefaultSorting")
    const mangaLibrary = useThemeValue("mangaLibraryCollectionDefaultSorting")
    const watchHistory = useSettingValue("library.enableWatchContinuity", false)
    const label = (option: { label: string }) => t(option.label, SORTING_DE[option.label] ?? option.label)
    const needsHistory = !watchHistory && [continueWatching, animeLibrary].some(value => value.includes("LAST_WATCHED"))
    return <SettingsGroup title={t("Sorting", "Sortierung")}
        note={needsHistory ? t("\"Most recent watch\" only works when watch history is on under App.", "„Zuletzt geschaut“ geht nur, wenn der Wiedergabeverlauf unter App an ist.") : undefined}>
        <SelectRow label={t("Continue watching", "Weiterschauen")} value={continueWatching}
            note={t("The order of the row with your next episodes on Home.", "In welcher Reihenfolge deine nächsten Folgen auf der Startseite stehen.")}
            defaultValue={THEME_DEFAULT_VALUES.continueWatchingDefaultSorting}
            options={CONTINUE_WATCHING_SORTING_OPTIONS.map(option => ({ value: option.value, label: label(option) }))}
            onChange={value => void save({ continueWatchingDefaultSorting: value })} />
        <SelectRow label={t("Anime library", "Anime-Bibliothek")} value={animeLibrary}
            note={t("The order of \"Anime on this device\" on Home. Your lists keep their own sorting.", "Die Reihenfolge von „Anime auf diesem Gerät“ auf der Startseite. Deine Listen haben ihre eigene Sortierung.")}
            defaultValue={THEME_DEFAULT_VALUES.animeLibraryCollectionDefaultSorting}
            options={ANIME_COLLECTION_SORTING_OPTIONS.filter(option => !option.value.includes("END")).map(option => ({ value: option.value, label: label(option) }))}
            onChange={value => void save({ animeLibraryCollectionDefaultSorting: value })} />
        <SelectRow label={t("Manga library", "Manga-Bibliothek")} value={mangaLibrary}
            note={t("The order of the manga in each list of your library.", "Die Reihenfolge der Manga in jeder Liste deiner Bibliothek.")}
            defaultValue={THEME_DEFAULT_VALUES.mangaLibraryCollectionDefaultSorting}
            options={MANGA_COLLECTION_SORTING_OPTIONS.filter(option => !option.value.includes("END")).map(option => ({ value: option.value, label: label(option) }))}
            onChange={value => void save({ mangaLibraryCollectionDefaultSorting: value })} />
    </SettingsGroup>
}

/** The grids' covers (cover-layout.ts CARD_SIZE_FACTORS), per device: a phone and a tablet want different sizes. */
function CardSizeRow({ t }: { t: Translate }) {
    const [size, setSize] = useAtom(cardSizeAtom)
    return <SelectRow label={t("Card size", "Kartengröße")} value={size} defaultValue="normal"
        note={t("Size of all covers: grids, rows and previews. Episode cards have their own setting. Only on this device.",
            "Größe aller Cover: Raster, Reihen und Vorschau. Folgenkarten haben eine eigene Einstellung. Nur auf diesem Gerät.")}
        options={[
            { value: "small", label: t("Small", "Klein"), note: t("More covers in each row.", "Mehr Cover in jeder Reihe.") },
            { value: "normal", label: t("Normal", "Normal") },
            { value: "large", label: t("Large", "Groß"), note: t("Fewer, bigger covers.", "Weniger, größere Cover.") },
        ]}
        onChange={value => setSize(value as CardSize)} />
}

/** Home's rows that move (home-discover-sections.tsx, continue-watching.tsx). */
function CarouselGroup({ t }: { t: Translate }) {
    const save = useSaveTheme()
    const disabled = useThemeValue("disableCarouselAutoScroll")
    return <SettingsGroup title={t("Home", "Startseite")}>
        <LocalSwitch label={t("Scroll carousels automatically", "Karussells automatisch weiterblättern")} checked={!disabled} defaultChecked
            onCheckedChange={checked => void save({ disableCarouselAutoScroll: !checked })}
            note={t("The trending title and upcoming episodes move on by themselves.", "Der Trend-Titel und die kommenden Folgen wechseln von selbst.")} />
        <ThemeSwitch field="smallerEpisodeCarouselSize" label={t("Smaller episode cards", "Kleinere Folgenkarten")}
            note={t("Continue watching and upcoming episodes show more cards at once.", "Bei „Weiterschauen“ und den kommenden Folgen siehst du mehr Karten auf einmal.")} />
    </SettingsGroup>
}

function PreloadGroup({ t }: { t: Translate }) {
    const [mode, setMode] = useAtom(__navigationPreloadModeAtom)
    const simulated = useIsSimulatedUser()
    return <SettingsGroup title={t("Loading ahead", "Vorab laden")}>
        <SelectRow label={t("Load anime pages ahead", "Anime-Seiten vorab laden")} disabled={simulated} value={simulated ? "disable" : mode}
            note={simulated ? t("Off without an AniList account, because of AniList's request limits.", "Ohne AniList-Konto aus, weil AniList die Zahl der Anfragen begrenzt.")
                : t("Only on this device. Loading ahead reaches AniList's request limit sooner.", "Nur auf diesem Gerät. Mit Vorabladen ist die Anfragegrenze von AniList schneller erreicht.")}
            defaultValue={simulated ? undefined : "default"}
            options={[
                {
                    value: "disable", label: t("Off", "Aus"),
                    note: t("A page loads only after you open it. Uses the fewest requests.", "Eine Seite lädt erst, wenn du sie öffnest. Braucht die wenigsten Anfragen."),
                },
                {
                    value: "default", label: t("When touched", "Bei Berührung"),
                    note: t("Starts loading when you rest a finger on a card for a moment.", "Lädt, sobald dein Finger kurz auf einer Karte liegt."),
                },
                {
                    value: "faster", label: t("When touched, sooner", "Bei Berührung, früher"),
                    note: t("Starts loading right when you touch a card. Pages open faster.", "Lädt sofort, wenn du eine Karte berührst. Seiten öffnen schneller."),
                },
                {
                    value: "viewport", label: t("When on screen", "Sobald sichtbar"),
                    note: t("Loads every card you can see. Fastest, and uses the most requests.", "Lädt jede Karte, die du siehst. Am schnellsten, braucht die meisten Anfragen."),
                },
            ]}
            onChange={value => setMode(value as NavigationPreloadMode)} />
    </SettingsGroup>
}

/** Accent colour (synced, a matter of taste) and AMOLED black (this screen only): both switch at once, appearance.ts */
function ColorsGroup({ t }: { t: Translate }) {
    const [accent, setAccent] = useAtom(accentColorAtom)
    const [amoled, setAmoled] = useAtom(amoledAtom)
    // AMOLED black has no effect in the light mode (palette.ts): greyed out there, with the reason
    const lightMode = usePalette().mode === "light"
    const names = {
        violet: t("Violet", "Violett"), blue: t("Blue", "Blau"), green: t("Green", "Grün"),
        pink: t("Pink", "Rosa"), orange: t("Orange", "Orange"), red: t("Red", "Rot"), mint: t("Mint", "Mint"),
    }
    // Stardust: the 1,000 downloads secret (settings-phone.tsx); shown once found here or once it came in by sync
    const unlocked = useAtomValue(stardustUnlockedAtom)
    const stardust = accent === STARDUST_ACCENT
    // First Snow: found by stirring up the snow on Home (home-winter.tsx); stays all year
    const snowFound = useAtomValue(firstSnowUnlockedAtom)
    const firstSnow = accent === FIRST_SNOW_ACCENT
    // an own color with a swatch of its own: the custom swatch is not lit as well
    const named = stardust || firstSnow
    const options = [
        ...ACCENT_IDS.map(id => ({ value: id as string, color: buildPalette(id, false).swatch, label: names[id] })),
        ...(unlocked || stardust ? [{ value: STARDUST_ACCENT as string, color: buildPalette(STARDUST_ACCENT, false).swatch, label: t("Stardust", "Sternenstaub") }] : []),
        ...(snowFound || firstSnow ? [{ value: FIRST_SNOW_ACCENT as string, color: buildPalette(FIRST_SNOW_ACCENT, false).swatch, label: t("First Snow", "Erster Schnee") }] : []),
    ]
    // an own colour ("custom:#rrggbb" in the same stored key): the sheet is mounted anew for each opening
    const [picker, setPicker] = React.useState({ open: false, opened: 0 })
    const own = customColor(accent)
    const shown = buildPalette(accent, false)
    return <>
        <SettingsGroup title={t("Colors", "Farben")}>
        <SwatchRow label={t("Accent color", "Akzentfarbe")} value={accent} options={options} defaultValue={DEFAULT_ACCENT}
            onChange={value => isAccentId(value) && setAccent(value)} scope="synced"
            custom={{
                label: t("Custom color", "Eigene Farbe"), selected: !!own && !named, color: own && !named ? shown.swatch : undefined,
                onPress: () => setPicker(now => ({ open: true, opened: now.opened + 1 })),
            }}
            note={t("Buttons, switches and highlights across the app.", "Knöpfe, Schalter und Hervorhebungen in der ganzen App.")} />
        <ColorModeRow t={t} />
        <LocalSwitch label={t("AMOLED black", "AMOLED-Schwarz")} checked={amoled} onCheckedChange={setAmoled} defaultChecked={false} disabled={lightMode}
            note={lightMode ? t("Only works in dark mode.", "Wirkt nur im dunklen Modus.") : t("True black background that saves power on OLED screens. Only on this device.",
                "Echt schwarzer Hintergrund, spart Strom auf OLED-Bildschirmen. Nur auf diesem Gerät.")} />
        </SettingsGroup>
        <CustomAccentSheet key={picker.opened} t={t} open={picker.open} onOpenChange={open => setPicker(now => ({ ...now, open }))}
            initial={own ?? shown.ramp[500]} amoled={amoled} onApply={setAccent} />
    </>
}

function ScreenGroup({ t }: { t: Translate }) {
    const [show, setShow] = useAtom(showStatusBarAtom)
    const [showNavigation, setShowNavigation] = useAtom(showNavigationBarAtom)
    const [intro, setIntro] = useAtom(startAnimationAtom)
    const [sound, setSound] = useAtom(startSoundAtom)
    const [snow, setSnow] = useAtom(winterSnowAtom)
    const { nextDay, jumped } = useNextWinterDay()
    return <SettingsGroup title={t("Screen", "Bildschirm")}>
        <LocalSwitch label={t("Show status bar", "Statusleiste anzeigen")} checked={show} onCheckedChange={setShow} defaultChecked={false}
            note={t("Clock and battery at the top. Always hidden in the player. Only on this device.",
                "Uhr und Akku oben. Im Player immer ausgeblendet. Nur auf diesem Gerät.")} />
        <LocalSwitch label={t("Show navigation bar", "Navigationsleiste anzeigen")} checked={showNavigation} onCheckedChange={setShowNavigation}
            defaultChecked={false}
            note={t("Android's gesture bar or buttons at the bottom. Always hidden in the player. Only on this device.",
                "Gestenleiste oder Tasten von Android unten. Im Player immer ausgeblendet. Nur auf diesem Gerät.")} />
        <LocalSwitch label={t("Start animation", "Startanimation")} checked={intro} onCheckedChange={setIntro} defaultChecked
            note={t("A short logo animation when the app opens. Tap to skip it. Only on this device.",
                "Eine kurze Logo-Animation beim Öffnen der App. Tippen überspringt sie. Nur auf diesem Gerät.")} />
        <LocalSwitch label={t("Start sound", "Startton")} checked={sound} onCheckedChange={setSound} defaultChecked disabled={!intro}
            note={t("A short sound with the start animation. Only on this device.",
                "Ein kurzer Ton zur Startanimation. Nur auf diesem Gerät.")} />
        <View {...nextDay}>
            <LocalSwitch label={t("Winter on Home", "Winter auf der Startseite")} checked={snow} onCheckedChange={next => !jumped.current && setSnow(next)} defaultChecked
                note={t("From December 21 to January 6. Only on this device.", "Vom 21. Dezember bis 6. Januar. Nur auf diesem Gerät.")} />
        </View>
    </SettingsGroup>
}

/**
 * Test builds only: a long press on the snow's switch jumps to the next day of the winter, until the app restarts. The
 * touches are only watched, the row keeps its press; `jumped` says that the press just ending was such a jump.
 */
function useNextWinterDay() {
    const language = useAppLanguage()
    const today = useToday()
    const [testDay, setTestDay] = useAtom(winterTestDayAtom)
    const jumped = React.useRef(false)
    const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined)
    const from = React.useRef({ x: 0, y: 0 })
    const stop = () => clearTimeout(timer.current)
    React.useEffect(() => () => clearTimeout(timer.current), [])
    const nextDay: ViewProps = APP_VARIANT_NAME === "release" ? {} : {
        onTouchStart: ({ nativeEvent: { pageX, pageY } }) => {
            stop()
            jumped.current = false
            from.current = { x: pageX, y: pageY }
            timer.current = setTimeout(() => {
                const day = nextWinterDay(testDay ?? today)
                jumped.current = true
                setTestDay(day)
                toast(formatDate(parseISO(day), language, "shortDayYear"))
            }, 600)
        },
        onTouchMove: ({ nativeEvent: { pageX, pageY } }) => {
            if (Math.hypot(pageX - from.current.x, pageY - from.current.y) > 10) stop()
        },
        onTouchEnd: stop,
        onTouchCancel: stop,
    }
    return { nextDay, jumped }
}

/** Spoilers (moved from App in 4.5.1): what stays hidden of the episodes after your progress */
function SpoilerGroup({ t }: { t: Translate }) {
    const hideSpoilers = useThemeValue("hideAnimeSpoilers")
    return (
        <SettingsGroup title={t("Spoilers", "Spoiler")}
            note={t("Applies to the episodes you have not watched yet.", "Gilt für die Folgen, die du noch nicht gesehen hast.")}>
            <ThemeSwitch field="hideAnimeSpoilers" label={t("Hide spoilers", "Spoiler ausblenden")}
                note={t("Episode pictures and texts stay hidden until you get there.", "Bilder und Texte von Folgen bleiben ausgeblendet, bis du so weit bist.")} />
            {hideSpoilers && <>
                <ThemeSwitch field="hideAnimeSpoilerThumbnails" label={t("Hide pictures", "Bilder ausblenden")} sub
                    note={t("Episode pictures and the big pictures in Discover stay covered.", "Folgenbilder und die großen Bilder in Entdecken bleiben verdeckt.")} />
                <ThemeSwitch field="hideAnimeSpoilerTitles" label={t("Hide titles", "Titel ausblenden")} sub
                    note={t("Episode titles stay hidden.", "Folgentitel bleiben ausgeblendet.")} />
                <ThemeSwitch field="hideAnimeSpoilerDescriptions" label={t("Hide descriptions", "Beschreibungen ausblenden")} sub
                    note={t("Episode summaries stay hidden.", "Inhaltsangaben der Folgen bleiben ausgeblendet.")} />
                <ThemeSwitch field="hideAnimeSpoilerSkipNextEpisode" label={t("Show the next episode", "Nächste Folge anzeigen")}
                    note={t("Starts hiding from the episode after the next one.", "Blendet erst ab der übernächsten Folge aus.")} sub />
            </>}
        </SettingsGroup>
    )
}

/** Dark, light or as the system, per device (ui-settings.ts); a stored setting whose effect comes in package 2 */
function ColorModeRow({ t }: { t: Translate }) {
    const [mode, setMode] = useAtom(colorModeAtom)
    return <SelectRow label={t("Color mode", "Farbmodus")} value={mode} defaultValue="dark"
        note={t("Only on this device.", "Nur auf diesem Gerät.")}
        options={[
            { value: "dark", label: t("Dark", "Dunkel") },
            { value: "light", label: t("Light", "Hell") },
            { value: "system", label: t("System", "System") },
        ]}
        onChange={value => setMode(value as ColorMode)} />
}
