/**
 * Publication slug builder: `/marketplace/{slug}` must be globally unique, so a short
 * random suffix is always appended (the base is derived from the title).
 */
export function slugifyTitle(title: string): string {
  const base = title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  return base || "training-set";
}

export function buildPublicationSlug(title: string): string {
  const suffix = Math.random().toString(36).slice(2, 8);
  return `${slugifyTitle(title)}-${suffix}`;
}
