declare module 'sql.js' {
  export interface SqlJsStatic {
    Database: typeof Database
  }
  export class Database {
    constructor(data?: ArrayLike<number> | Buffer)
    run(sql: string): void
    exec(sql: string): unknown[]
    prepare(sql: string): Statement
    close(): void
  }
  export class Statement {
    bind(values?: unknown[] | Record<string, unknown>): void
    step(): boolean
    get(): unknown[]
    getAsObject(): Record<string, unknown>
    reset(): void
    free(): boolean
  }
  export default function initSqlJs(
    config?: { locateFile?: (file: string) => string; wasmBinary?: ArrayBuffer | Uint8Array },
  ): Promise<SqlJsStatic>
}
