import {sharedMemory} from '@/app/framework/memory';
// One memory for what the sources parse out of their files and listings (app/framework/memory.ts). A source that
// reads a whole file (a registry of 90,000 mines, a year of road accidents) keeps the parsed rows so the next call does
// not parse again — but each source kept its own copy for as long as the process lived, in every process, and together
// they held gigabytes. Here they share one budget (RAW_MEMORY_MB, 400 MB a process). The file itself stays on disk
// (dump.ts), so a dropped copy costs one more parse, never one more download.
// key: the source's id and what it holds ("spec_cpu", "uk_accidents:2023"), unique across sources.
const memory=sharedMemory('sources',(Number(process.env.RAW_MEMORY_MB)||400)*1e6);
export const remembered=memory.remembered;
export const forget=memory.forget;
export const memoryUse=memory.use;
