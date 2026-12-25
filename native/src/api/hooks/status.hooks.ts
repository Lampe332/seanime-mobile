import { useCoreMutation, useCoreQuery } from "@/api/client/core-hooks"
import type { UpdateHomeItems_Variables } from "@/api/generated/endpoint.types"
import { API_ENDPOINTS } from "@/api/generated/endpoints"
import type { Models_HomeItem, Status } from "@/api/generated/types"
import { toast } from "@/components/ui/toast/toast-store"
import { tr } from "@/lib/app-language"
import { useQueryClient } from "@tanstack/react-query"
import { homeItemsSaveOptions } from "./home-items-sync"

const { STATUS } = API_ENDPOINTS

export function useGetStatus() {
    // the core may still be starting
    return useCoreQuery<Status>(STATUS.GetStatus, { retry: 6, retryDelay: 1000 })
}

export function useGetHomeItems() {
    return useCoreQuery<Models_HomeItem[]>(STATUS.GetHomeItems)
}

function sayHomeNotSaved() {
    toast.error(
        tr("Your change could not be saved. Home is back as it was.", "Deine Änderung konnte nicht gespeichert werden. Die Startseite ist wieder wie vorher."),
        { id: "home-items-save" },
    )
}

/** The change shows at once (home-items-sync.ts), so a success is not announced */
export function useUpdateHomeItems() {
    const queryClient = useQueryClient()
    return useCoreMutation<null, UpdateHomeItems_Variables>(STATUS.UpdateHomeItems, homeItemsSaveOptions(queryClient, sayHomeNotSaved))
}
