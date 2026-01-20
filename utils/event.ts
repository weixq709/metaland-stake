import {  ContractTransactionReceipt, Interface, LogDescription } from "ethers";

export function getEventFromLogs(contractInterface: Interface, receipt: ContractTransactionReceipt | null, eventName: string) : LogDescription | null {
    if (receipt == null) {
        return null;
    }

    const targetEvent = receipt.logs.find((log) => {
        try {
            const parsed = contractInterface.parseLog({
                topics: log.topics as string[],
                data: log.data
            });
            return parsed?.name === eventName;
        } catch {
            return false;
        }
    });

    if(!targetEvent) {
        return null;
    }

    const parsedEvent = contractInterface.parseLog({
        topics: targetEvent!.topics as string[],
        data: targetEvent!.data
    });
    return parsedEvent;
}