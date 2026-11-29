// GET /api/quick-check?year=&make=&model= — the free, code-only quick check of any car (no LLM).
import { connection } from "next/server";
import { handleQuickCheck } from "@/lib/api/carSearch";
import { carSearchDeps } from "../_carSearchDeps";

export const maxDuration = 60;

export async function GET(request: Request): Promise<Response> {
  await connection();
  return handleQuickCheck(request, carSearchDeps);
}
