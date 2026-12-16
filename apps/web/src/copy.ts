/**
 * Copies the text of a field. navigator.clipboard exists only on https and localhost; in a hall the
 * app runs on plain http, where the older way through the selection still works.
 */
export async function copyField(field: HTMLInputElement): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(field.value);
    return true;
  } catch {
    const before = document.activeElement as HTMLElement | null;
    field.select();
    const ok = document.execCommand("copy");
    before?.focus();
    return ok;
  }
}
