import { type Translate } from "@/lib/app-language"
import { InfoRow, SettingsGroup } from "@/main/settings/_components/settings-kit"
import React from "react"
import { traktClientId } from "@/core/trackers/config"

/** The notice Trakt's API Use Policy asks for (developer.trakt.tv, Production access): its wording, word for word */
export function TraktAttributionGroup({ t }: { t: Translate }) {
    // no notice while the build has no Trakt (no client ID, see core/trackers/config.ts); the search reads the same
    const shown = !!traktClientId()
    return <>
        {shown && <SettingsGroup title="Trakt">
            <InfoRow label={t("Seanime Mobile uses Trakt but is not endorsed or certified by Trakt.",
                "Seanime Mobile nutzt Trakt, wird aber von Trakt weder unterstützt noch zertifiziert.")} />
        </SettingsGroup>}
    </>
}
