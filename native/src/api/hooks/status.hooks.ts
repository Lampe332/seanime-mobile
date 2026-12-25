import { useCoreMutation, useCoreQuery } from "@/api/client/core-hooks"
import type { SaveHomeItemsInput } from "@/api/types/variables"
import { API_ENDPOINTS } from "@/api/endpoints"
import type { HomeItem, Status } from "@/api/types"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/language/app-language"
import { useQueryClient } from "@tanstack/react-query"
import { homeItemsSaveOptions } from "./home-items-sync"

const { STATUS } = API_ENDPOINTS

export function useStatusData() {
    // the core may still be starting
    return useCoreQuery<Status>(STATUS.GetStatus, { retry: 6, retryDelay: 1000 })
}

export function useHomeItems() {
    return useCoreQuery<HomeItem[]>(STATUS.GetHomeItems)
}

function sayHomeNotSaved() {
    toast.error(
        tr("Your change could not be saved. Home is back as it was.", "Deine Änderung konnte nicht gespeichert werden. Die Startseite ist wieder wie vorher."),
        { id: "home-items-save" },
    )
}

/** The change shows at once (home-items-sync.ts), so a success is not announced */
export function useSaveHomeItems() {
    const queryClient = useQueryClient()
    return useCoreMutation<null, SaveHomeItemsInput>(STATUS.UpdateHomeItems, homeItemsSaveOptions(queryClient, sayHomeNotSaved))
}
