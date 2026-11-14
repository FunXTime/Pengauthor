import Link from "next/link";
import Form from "../Form";
import Icon from "@/components/Icon";
import { DEFAULT_NOTE } from "@/config";
import { resolveCode } from "@/lib/notes";

export default async function NotePage({
  params
}) {
  const { identifier } = await params;
  const stored = await resolveCode(identifier);

  if (!stored) {
    return (
      <main className="flex min-h-[calc(100vh-4rem)] items-center justify-center p-8">
        <div className="mx-auto flex max-w-2xl flex-col items-center text-center">
          <Icon
            name="invalidNote"
            className="mb-6 h-24 w-24"
          />
          <h1 className="text-3xl font-akira text-ink">
            Oh no!
          </h1>
          <p className="mt-4">
            You've been linked to an invalid note! The note code in the
            URL does not map to a valid note. <Link href="/note" className="blue">Create a new note</Link>, or contact the person who shared this faulty note.
          </p>
          <p className="mt-4">
            By the way, shortened note links automatically expire 90 days after
            they're created.
          </p>
        </div>
      </main>
    );
  }

  return (
    <Form
      initialNote={{
        ...DEFAULT_NOTE,
        date: new Date().toISOString(),
        ...stored
      }}
      initialCode={identifier}
    />
  );
}
