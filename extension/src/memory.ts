/** Soft memory limit for the Go engine: 25% of RAM, clamped to 512 MiB..2 GiB. */
export function engineMemoryLimitMb(totalBytes: number): number {
  const totalMb = Math.floor(totalBytes / (1024 * 1024));
  return Math.max(512, Math.min(2048, Math.floor(totalMb * 0.25)));
}
