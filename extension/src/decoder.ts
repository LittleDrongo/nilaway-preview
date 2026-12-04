// Splits a byte stream into newline-delimited JSON messages.
export class LineDecoder {
  private buffer = "";

  /** push appends a chunk and returns every complete line it now holds. */
  push(chunk: string): string[] {
    this.buffer += chunk;
    const lines: string[] = [];
    let index = this.buffer.indexOf("\n");
    while (index >= 0) {
      const line = this.buffer.slice(0, index).trim();
      if (line.length > 0) {
        lines.push(line);
      }
      this.buffer = this.buffer.slice(index + 1);
      index = this.buffer.indexOf("\n");
    }
    return lines;
  }

  /** flush returns whatever is left, e.g. when the process exits. */
  flush(): string | undefined {
    const rest = this.buffer.trim();
    this.buffer = "";
    return rest.length > 0 ? rest : undefined;
  }
}
