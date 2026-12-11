"use client";

import { useRef, useState } from "react";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { foldText, mentionQuery, splitMentions, type WallPerson } from "@/lib/tours/mentions";

interface Props {
  value: string;
  onChange: (value: string) => void;
  /** A quienes se puede mencionar (sin la persona que escribe). */
  people: WallPerson[];
  multiline?: boolean;
  placeholder: string;
  label: string;
  maxLength: number;
}

/** Campo de texto del muro: al escribir "@" ofrece a quienes van en la gira. */
export function MentionField({ value, onChange, people, multiline, placeholder, label, maxLength }: Props) {
  const ref = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  const [caret, setCaret] = useState(0);
  const [active, setActive] = useState(0);
  const [dismissed, setDismissed] = useState(false);

  const query = dismissed ? null : mentionQuery(value.slice(0, caret));
  const options = query === null ? [] : people.filter((p) => foldText(p.name).includes(foldText(query))).slice(0, 6);
  const current = Math.min(active, Math.max(0, options.length - 1));

  function pick(person: WallPerson) {
    if (query === null) return;
    const start = caret - query.length - 1;
    const inserted = `@${person.name} `;
    onChange(value.slice(0, start) + inserted + value.slice(caret));
    const next = start + inserted.length;
    setCaret(next);
    requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.setSelectionRange(next, next);
    });
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (options.length === 0) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActive((current + (e.key === "ArrowDown" ? 1 : options.length - 1)) % options.length);
    } else if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      pick(options[current]);
    } else if (e.key === "Escape") {
      setDismissed(true);
    }
  }

  const shared = {
    ref,
    value,
    placeholder,
    maxLength,
    "aria-label": label,
    "aria-autocomplete": "list" as const,
    "aria-expanded": options.length > 0,
    onKeyDown,
    onChange: (e: React.ChangeEvent<HTMLTextAreaElement | HTMLInputElement>) => {
      onChange(e.target.value);
      setCaret(e.target.selectionStart ?? e.target.value.length);
      setDismissed(false);
      setActive(0);
    },
    onSelect: (e: React.SyntheticEvent<HTMLTextAreaElement | HTMLInputElement>) => setCaret(e.currentTarget.selectionStart ?? 0),
  };

  return (
    <div className="relative min-w-0 flex-1">
      {multiline ? <Textarea {...shared} /> : <Input {...shared} />}
      {options.length > 0 && (
        <ul role="listbox" aria-label="Personas de la gira" className="absolute left-0 top-full z-20 mt-1 max-h-56 w-full max-w-xs overflow-auto rounded-lg border bg-popover p-1 text-sm shadow-md">
          {options.map((p, i) => (
            <li key={p.id} role="option" aria-selected={i === current}>
              <button
                type="button"
                // mousedown y no click: el clic le quitaria el foco al campo antes de insertar.
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(p);
                }}
                className={`w-full cursor-pointer truncate rounded-md px-2 py-1.5 text-left ${i === current ? "bg-muted" : "hover:bg-muted"}`}
              >
                {p.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Texto del muro con las menciones resaltadas. */
export function MentionText({ text, people }: { text: string; people: WallPerson[] }) {
  return (
    <>
      {splitMentions(text, people).map((part, i) =>
        part.person ? (
          <span key={i} className="font-medium text-primary">{part.text}</span>
        ) : (
          <span key={i}>{part.text}</span>
        )
      )}
    </>
  );
}
