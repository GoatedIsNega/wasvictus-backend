import type { GateResponses } from "@/models/gate";

export const responses: GateResponses = {
  charged: (response = "ORDER_PLACED") => ({ response, status: "charged" }),
  approved: (response = "Approved") => ({ response, status: "approved" }),
  declined: (response = "CARD_DECLINED") => ({ response, status: "declined" }),
  error: (response = "Error") => ({ response, status: "error" }),
};
