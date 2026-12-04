import type { CallRecord, IceServerConfig, PaginationMeta } from "@/types/chat";
import { apiRequest } from "./client";

type IceServersResponse = {
  success: boolean;
  data: {
    iceServers: IceServerConfig[];
  };
};

type ListCallsResponse = {
  success: boolean;
  data: CallRecord[];
  pagination: PaginationMeta;
};

export async function getIceServers(): Promise<IceServerConfig[]> {
  const response = await apiRequest<IceServersResponse>("/calls/ice-servers", {
    method: "GET",
  });
  return response.data.iceServers;
}

export async function getConversationCalls(
  conversationId: string,
  params: { page?: number; limit?: number } = {}
): Promise<{ items: CallRecord[]; pagination: PaginationMeta }> {
  const response = await apiRequest<ListCallsResponse>(
    `/conversations/${encodeURIComponent(conversationId)}/calls`,
    {
      method: "GET",
      query: {
        page: params.page,
        limit: params.limit,
      },
    }
  );
  return {
    items: response.data,
    pagination: response.pagination,
  };
}
