import { callCampusApi } from "@/lib/campus-api";

export async function POST() { return callCampusApi("bootstrap-admin"); }
