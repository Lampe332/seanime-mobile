import { type Translate } from "@/lib/app-language"
import { InfoRow, SettingsGroup } from "@/main/settings/_components/settings-kit"
import { TMDB_LOGO_SVG } from "@/main/settings/_lib/tmdb-logo"
import React from "react"
import { View } from "react-native"
import { SvgXml } from "react-native-svg"

/** The attribution TMDB asks for (plan "Medienserver und Metadaten" §7): its logo, when the file is there, and the sentence */
export function TmdbAttributionGroup({ t }: { t: Translate }) {
    return <SettingsGroup title="TMDB">
        {TMDB_LOGO_SVG && <View className="w-full bg-sm-surface-raised px-4 pb-1 pt-4" accessible accessibilityLabel="TMDB">
            <SvgXml xml={TMDB_LOGO_SVG} width={120} height={16} />
        </View>}
        <InfoRow label={t("This product uses the TMDB API but is not endorsed or certified by TMDB.",
            "Dieses Produkt nutzt die TMDB-API, wird aber von TMDB weder unterstützt noch zertifiziert.")} />
    </SettingsGroup>
}
