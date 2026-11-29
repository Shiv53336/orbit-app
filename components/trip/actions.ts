"use client";

import { copyText } from "@/lib/clipboard";
import { toast } from "../ui/Toast";

export async function copyInvite(code: string) {
  toast((await copyText(code)) ? `Invite code ${code} copied!` : `Invite code: ${code}`);
}
