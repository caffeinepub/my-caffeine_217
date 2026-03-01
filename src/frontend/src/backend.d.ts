import type { Principal } from "@icp-sdk/core/principal";
export interface Some<T> {
    __kind__: "Some";
    value: T;
}
export interface None {
    __kind__: "None";
}
export type Option<T> = Some<T> | None;
export interface HistoryEntry {
    value: number;
    savedAt: string;
}
export interface backendInterface {
    clearDay(date: string): Promise<void>;
    getAllData(): Promise<Array<[string, Array<HistoryEntry>]>>;
    resetAll(): Promise<void>;
    saveDayEntry(date: string, value: number, savedAt: string): Promise<void>;
}
