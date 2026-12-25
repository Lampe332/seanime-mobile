import { ExtensionRepo_MangaProviderExtensionItem, HibikeManga_ChapterDetails } from "@/api/generated/types"
import { useGetMangaEntryChapters } from "@/api/hooks/manga.hooks"
import { LANGUAGE_NAMES } from "@/lib/language-names.generated"
import { isNoEntryFound } from "@/main/onlinestream/_lib/onlinestream-source"
import React from "react"
import { useHandleMangaProviderExtensions } from "./handle-manga-providers"
import { useSelectedMangaFilters, useSelectedMangaProvider } from "./handle-manga-selected-provider"
import { MangaEntryFilters } from "./manga-preferences"

type Option = { value: string, label: string }

const distinct = (values: (string | undefined)[]) => [...new Set(values.filter((value): value is string => !!value))]

/** The chapters the filters leave, and what each filter can still be set to given the other one */
export function chapterChoices(
    chapters: HibikeManga_ChapterDetails[] | undefined,
    source: ExtensionRepo_MangaProviderExtensionItem | undefined,
    filters: MangaEntryFilters,
) {
    const all = chapters ?? []
    const { supportsMultiLanguage, supportsMultiScanlator } = source?.settings ?? {}
    const language = supportsMultiLanguage ? filters.language : ""
    const scanlator = supportsMultiScanlator ? filters.scanlators[0] : ""
    const inLanguage = language ? all.filter(chapter => chapter.language === language) : all
    const byScanlator = scanlator ? all.filter(chapter => chapter.scanlator === scanlator) : all

    const languageOptions: Option[] = supportsMultiLanguage
        ? distinct(byScanlator.map(chapter => chapter.language))
            .map(value => ({ value, label: LANGUAGE_NAMES[value]?.nativeName }))
            .filter(option => !!option.label)
        : []
    const scanlatorOptions: Option[] = supportsMultiScanlator
        ? distinct(inLanguage.map(chapter => chapter.scanlator)).map(name => ({ value: name, label: name }))
        : []

    return {
        shown: scanlator ? inLanguage.filter(chapter => chapter.scanlator === scanlator) : inLanguage,
        languageOptions,
        scanlatorOptions,
    }
}

/** Everything the chapter list of one manga shows and lets the reader pick */
export function useHandleMangaChapters(mediaId: string | null) {
    const { providerOptions, providerExtensionsLoading } = useHandleMangaProviderExtensions()
    const { selectedExtension, selectedProvider, setSelectedProvider } = useSelectedMangaProvider(mediaId)
    const { data, isLoading, isError, error, refetch } = useGetMangaEntryChapters({
        mediaId: Number(mediaId),
        provider: selectedProvider || undefined,
    })
    const { selectedFilters, setSelectedLanguage, setSelectedScanlator } =
        useSelectedMangaFilters(mediaId, selectedExtension, selectedProvider, !isLoading)

    const { shown, languageOptions, scanlatorOptions } = React.useMemo(() => chapterChoices(data?.chapters, selectedExtension, selectedFilters),
        [data?.chapters, selectedExtension, selectedFilters])
    const chapterContainer = React.useMemo(() => data && { ...data, chapters: data.chapters && shown }, [data, shown])

    return {
        selectedExtension,
        providerExtensionsLoading,
        providerOptions,
        selectedProvider,
        setSelectedProvider,
        selectedFilters,
        setSelectedLanguage,
        setSelectedScanlator,
        languageOptions,
        scanlatorOptions,
        chapterContainer,
        chapterContainerLoading: isLoading,
        // a list that is there stays when reloading fails offline
        chapterContainerError: isError && !data,
        // the source answered but does not know the manga: not a connection error
        chapterContainerNoMatch: isError && isNoEntryFound(error),
        refetchChapterContainer: refetch,
    }
}
