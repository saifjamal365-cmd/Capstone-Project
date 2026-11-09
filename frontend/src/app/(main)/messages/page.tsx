import type { Metadata } from "next";
import { Icon } from "@/components/icons";

export const metadata: Metadata = { title: "Messages" };

export default function MessagesHome() {
  return (
    <div className="grid flex-1 place-items-center p-8 text-center">
      <div>
        <Icon name="message" size={40} className="mx-auto text-brand" />
        <p className="mt-3 text-lg font-bold text-heading">Choose a conversation</p>
        <p className="mx-auto max-w-xs text-sm text-muted">
          Talk with HTU students, interns and graduates. Ask for guidance, share opportunities, plan projects.
        </p>
      </div>
    </div>
  );
}
