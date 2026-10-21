import { ServiceResponse } from "@/server/common/models/serviceResponse";
import { createHandler } from "@/server/http/handler";

export const GET = createHandler({}, async () => ServiceResponse.success("Service is healthy", null));
