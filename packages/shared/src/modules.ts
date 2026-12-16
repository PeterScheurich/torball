// Optional parts of a tournament. The lead switches them on per tournament (decision 2026-12-15); a
// plain tournament shows only the basics. A new module is one line here plus its own folder - the
// basics never import from a module, they only ask whether it is on.
export const MODULES = ["referees", "protocol"] as const;
export type Module = (typeof MODULES)[number];
export type ModuleSettings = Partial<Record<Module, boolean>>;

export const moduleOn = (settings: ModuleSettings | undefined, module: Module) => settings?.[module] === true;
