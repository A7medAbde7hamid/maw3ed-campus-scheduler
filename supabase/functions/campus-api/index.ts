// campus-api: the single edge function behind the admin app and the student
// portal. Every action lives in the modules beside this file; this entry point
// only wires the router to the runtime and applies the CORS rules to whatever
// it returns.
import { handler, withCors } from "./router.ts";
import { reply } from "./config.ts";

Deno.serve(async (request) => {
  let response: Response;
  try { response = await handler(request); }
  catch (error) {
    console.error("campus-api failure", error);
    response = reply({ error: "تعذر إكمال العملية. حاول مرة أخرى أو تواصل مع مسؤول النظام." }, 500);
  }
  return withCors(request, response);
});
