// Menciones del muro de la gira: en el texto se escribe "@Nombre Apellido".
// No se guardan aparte: se reconocen comparando el texto con los nombres de
// quienes van en la gira, tanto para resaltarlas como para avisar.
export interface WallPerson {
  id: string;
  name: string;
}

/** Minusculas y sin tildes, para comparar nombres como los escribe la gente. */
export function foldText(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export interface MentionPart {
  text: string;
  /** Persona mencionada, o null si el trozo es texto normal. */
  person: WallPerson | null;
}

const NAME_CHAR = /[\p{L}\p{N}_]/u;

/** Parte el texto en trozos normales y menciones. Gana el nombre mas largo que calce. */
export function splitMentions(text: string, people: WallPerson[]): MentionPart[] {
  const candidates = people
    .filter((p) => p.name.trim())
    .map((p) => ({ person: p, folded: foldText(p.name.trim()) }))
    .sort((a, b) => b.folded.length - a.folded.length);
  const parts: MentionPart[] = [];
  let plain = "";
  let i = 0;
  while (i < text.length) {
    const startsWord = i === 0 || !NAME_CHAR.test(text[i - 1]);
    if (text[i] === "@" && startsWord) {
      const hit = candidates.find((c) => {
        const end = i + 1 + c.person.name.trim().length;
        // El nombre debe terminar ahi: "@Ana" no calza dentro de "@Anabel".
        return foldText(text.slice(i + 1, end)) === c.folded && (end >= text.length || !NAME_CHAR.test(text[end]));
      });
      if (hit) {
        const end = i + 1 + hit.person.name.trim().length;
        if (plain) parts.push({ text: plain, person: null });
        plain = "";
        parts.push({ text: text.slice(i, end), person: hit.person });
        i = end;
        continue;
      }
    }
    plain += text[i];
    i += 1;
  }
  if (plain) parts.push({ text: plain, person: null });
  return parts;
}

/** Ids de las personas mencionadas en el texto, sin repetir. */
export function mentionedIds(text: string, people: WallPerson[]): string[] {
  return Array.from(new Set(splitMentions(text, people).flatMap((p) => (p.person ? [p.person.id] : []))));
}

/** Lo que la persona va escribiendo despues de un "@" justo antes del cursor, o null si no esta mencionando. */
export function mentionQuery(textBeforeCaret: string): string | null {
  const m = /(?:^|[^\p{L}\p{N}_@])@([\p{L}\p{N}_]*)$/u.exec(textBeforeCaret);
  return m ? m[1] : null;
}
