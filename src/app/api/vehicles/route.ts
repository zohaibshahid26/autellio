// GET /api/vehicles — model years, makes and models with NHTSA complaint data, for searching any car.
import { connection } from "next/server";
import { handleVehicles } from "@/lib/api/carSearch";
import { carSearchDeps } from "../_carSearchDeps";

export async function GET(request: Request): Promise<Response> {
  await connection();
  return handleVehicles(request, carSearchDeps);
}
