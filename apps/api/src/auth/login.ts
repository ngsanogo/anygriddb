import { z } from "zod";
import { givenPasswordSchema } from "./signup.js";

export const loginInputSchema = z.object({
  email: z.email().max(254),
  password: givenPasswordSchema,
});
