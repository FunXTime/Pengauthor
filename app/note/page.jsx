import Form from "./Form";
import { DEFAULT_NOTE } from "@/config";

export default function NotePage() {
  return (
    <Form
      initialNote={{
        ...DEFAULT_NOTE,
        date: new Date().toISOString()
      }}
      initialCode={null}
    />
  );
}
