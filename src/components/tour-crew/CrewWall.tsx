"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { es } from "date-fns/locale";
import { ImagePlus, Send, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/shared/ConfirmProvider";
import { apiJson } from "@/components/tours/itinerary-labels";
import { MentionField, MentionText } from "@/components/tour-crew/MentionField";
import { CrewReactions } from "@/components/tour-crew/CrewReactions";
import { supabase } from "@/lib/supabase";
import type { WallPerson } from "@/lib/tours/mentions";
import type { WallPost } from "@/types/tour-itinerary";

const WALL_BUCKET = "tour-wall";
const MAX_SIDE = 1600;

/** Reescala la foto en el navegador (lado mayor 1600 px, JPEG) antes de subirla. */
async function shrinkImage(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No se pudo procesar la foto");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No se pudo procesar la foto"))), "image/jpeg", 0.85)
  );
}

const ago = (iso: string) => formatDistanceToNow(new Date(iso), { addSuffix: true, locale: es });

function Avatar({ name }: { name: string }) {
  return (
    <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium uppercase">
      {name.slice(0, 2)}
    </span>
  );
}

interface CardProps {
  tourId: string;
  post: WallPost;
  /** Todos los de la gira (para resaltar) y a quienes puede mencionar quien escribe. */
  people: WallPerson[];
  mentionable: WallPerson[];
  onChanged: () => void;
}

function PostCard({ tourId, post, people, mentionable, onChanged }: CardProps) {
  const confirm = useConfirm();
  const [comment, setComment] = useState("");
  const [sending, setSending] = useState(false);
  const base = `/api/mi-gira/${tourId}/muro/${post.id}`;

  async function run(action: () => Promise<unknown>) {
    try {
      await action();
      onChanged();
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function sendComment(e: React.FormEvent) {
    e.preventDefault();
    if (!comment.trim()) return;
    setSending(true);
    await run(async () => {
      await apiJson(`${base}/comentarios`, "POST", { body: comment });
      setComment("");
    });
    setSending(false);
  }

  async function removePost() {
    if (!(await confirm({ title: "¿Eliminar esta publicación?", description: "Se borran también sus comentarios.", confirmLabel: "Eliminar" }))) return;
    await run(() => apiJson(base, "DELETE"));
  }

  return (
    <article className="overflow-hidden rounded-xl border bg-card">
      <header className="flex items-center gap-2 px-3 pt-3">
        <Avatar name={post.authorName} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{post.authorName}</p>
          <p className="text-xs text-muted-foreground">{ago(post.createdAt)}</p>
        </div>
        {post.canDelete && (
          <Button size="icon-sm" variant="ghost" onClick={removePost} aria-label="Eliminar publicación" className="cursor-pointer">
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </header>
      {post.body && <p className="whitespace-pre-line px-3 pt-2 text-sm"><MentionText text={post.body} people={people} /></p>}
      {post.imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- URL firmada de un bucket privado: no pasa por el optimizador de Next
        <img src={post.imageUrl} alt={post.body ? "" : `Foto de ${post.authorName}`} loading="lazy" className="mt-2 max-h-[70vh] w-full bg-muted object-contain" />
      )}
      <div className="space-y-2 px-3 py-3">
        <CrewReactions url={`${base}/reaccion`} reactions={post.reactions} onChanged={onChanged} />
        {post.comments.map((c) => (
          <div key={c.id} className="flex items-start gap-2 text-sm">
            <p className="min-w-0 flex-1 rounded-lg bg-muted px-2.5 py-1.5">
              <span className="font-medium">{c.authorName}</span> <span className="whitespace-pre-line"><MentionText text={c.body} people={people} /></span>
              <span className="block text-[11px] text-muted-foreground">{ago(c.createdAt)}</span>
            </p>
            {c.canDelete && (
              <Button
                size="icon-xs"
                variant="ghost"
                onClick={() => run(() => apiJson(`${base}/comentarios?commentId=${c.id}`, "DELETE"))}
                aria-label="Eliminar comentario"
                className="mt-1 cursor-pointer"
              >
                <X className="h-3 w-3" />
              </Button>
            )}
          </div>
        ))}
        <form onSubmit={sendComment} className="flex gap-2">
          <MentionField value={comment} onChange={setComment} people={mentionable} placeholder="Comenta; usa @ para mencionar" label="Comentario" maxLength={1000} />
          <Button type="submit" size="icon" variant="outline" disabled={!comment.trim() || sending} aria-label="Enviar comentario" className="cursor-pointer">
            <Send className="h-4 w-4" />
          </Button>
        </form>
      </div>
    </article>
  );
}

// Muro interno de la gira: fotos y comentarios solo entre quienes viajan.
export function CrewWall({ tourId }: { tourId: string }) {
  const [posts, setPosts] = useState<WallPost[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [people, setPeople] = useState<WallPerson[]>([]);
  const [viewerId, setViewerId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(() => {
    fetch(`/api/mi-gira/${tourId}/muro`, { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error ?? "No se pudo cargar el muro");
        setPosts(d.posts as WallPost[]);
        setHasMore(Boolean(d.hasMore));
        setPeople((d.people as WallPerson[]) ?? []);
        setViewerId(d.viewerId ?? null);
        setLoadError(null);
      })
      .catch((e: Error) => setLoadError(e.message));
  }, [tourId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => {
      URL.revokeObjectURL(url);
      setPreview(null);
    };
  }, [file]);

  async function loadMore() {
    const last = posts?.[posts.length - 1];
    if (!last) return;
    try {
      const d = await apiJson(`/api/mi-gira/${tourId}/muro?before=${encodeURIComponent(last.createdAt)}`, "GET");
      setPosts((prev) => [...(prev ?? []), ...(d.posts as WallPost[])]);
      setHasMore(Boolean(d.hasMore));
    } catch (e) {
      toast.error((e as Error).message);
    }
  }

  async function publish(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim() && !file) return;
    setPublishing(true);
    try {
      let imagePath: string | null = null;
      if (file) {
        const blob = await shrinkImage(file);
        const signed = await apiJson(`/api/mi-gira/${tourId}/muro/upload-url`, "POST", { contentType: "image/jpeg" });
        const { error } = await supabase.storage.from(WALL_BUCKET).uploadToSignedUrl(signed.path, signed.token, blob, { contentType: "image/jpeg" });
        if (error) throw new Error("No se pudo subir la foto. Intenta de nuevo.");
        imagePath = signed.path;
      }
      await apiJson(`/api/mi-gira/${tourId}/muro`, "POST", { body: text, imagePath });
      setText("");
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
      load();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setPublishing(false);
    }
  }

  const mentionable = people.filter((p) => p.id !== viewerId);

  return (
    <div className="space-y-4">
      <form onSubmit={publish} className="space-y-2 rounded-xl border bg-card p-3">
        <MentionField multiline value={text} onChange={setText} people={mentionable} placeholder="Comparte algo con la gira; usa @ para mencionar a alguien" label="Nueva publicación" maxLength={2000} />
        {preview && (
          <div className="relative inline-block">
            {/* eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob:) */}
            <img src={preview} alt="Foto elegida" className="max-h-48 rounded-lg" />
            <Button
              type="button"
              size="icon-xs"
              variant="secondary"
              onClick={() => {
                setFile(null);
                if (fileInput.current) fileInput.current.value = "";
              }}
              aria-label="Quitar foto"
              className="absolute right-1 top-1 cursor-pointer"
            >
              <X className="h-3 w-3" />
            </Button>
          </div>
        )}
        <div className="flex items-center justify-between gap-2">
          <input ref={fileInput} type="file" accept="image/*" className="sr-only" id="wall-photo" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <label htmlFor="wall-photo" className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-sm hover:bg-muted">
            <ImagePlus className="h-4 w-4" /> Foto
          </label>
          <Button type="submit" disabled={(!text.trim() && !file) || publishing} className="cursor-pointer">
            {publishing ? "Publicando…" : "Publicar"}
          </Button>
        </div>
      </form>

      {loadError && <p className="text-sm text-destructive">{loadError}</p>}
      {posts === null && !loadError && <p className="text-sm text-muted-foreground">Cargando el muro…</p>}
      {posts?.length === 0 && <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">El muro está vacío. Sube la primera foto de la gira.</p>}
      {posts?.map((p) => <PostCard key={p.id} tourId={tourId} post={p} people={people} mentionable={mentionable} onChanged={load} />)}
      {hasMore && (
        <Button variant="outline" onClick={loadMore} className="w-full cursor-pointer">Ver publicaciones anteriores</Button>
      )}
    </div>
  );
}
