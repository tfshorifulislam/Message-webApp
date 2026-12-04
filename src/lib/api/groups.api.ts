import type {
  Chat,
  ConversationParticipant,
  ConversationRole,
} from "@/types/chat";
import { apiRequest } from "./client";

type DataResponse<T> = {
  success: boolean;
  data: T;
};

type MessageResponse = {
  success: boolean;
  message: string;
};

export type CreateGroupInput = {
  name: string;
  description?: string;
  avatarUrl?: string | null;
  memberIds: string[];
};

export type UpdateGroupInput = {
  name?: string;
  description?: string;
  avatarUrl?: string | null;
};

export async function createGroup(input: CreateGroupInput): Promise<Chat> {
  const response = await apiRequest<DataResponse<Chat>>("/conversations", {
    method: "POST",
    body: {
      type: "group",
      ...input,
    },
  });
  return response.data;
}

export async function updateGroup(
  conversationId: string,
  input: UpdateGroupInput
): Promise<Chat> {
  const response = await apiRequest<DataResponse<Chat>>(
    `/conversations/${encodeURIComponent(conversationId)}`,
    {
      method: "PATCH",
      body: input,
    }
  );
  return response.data;
}

export async function deleteGroup(conversationId: string): Promise<void> {
  await apiRequest<MessageResponse>(
    `/conversations/${encodeURIComponent(conversationId)}`,
    {
      method: "DELETE",
    }
  );
}

export async function addGroupMembers(
  conversationId: string,
  memberIds: string[]
): Promise<ConversationParticipant[]> {
  const response = await apiRequest<DataResponse<ConversationParticipant[]>>(
    `/conversations/${encodeURIComponent(conversationId)}/participants`,
    {
      method: "POST",
      body: { memberIds },
    }
  );
  return response.data;
}

export async function removeGroupMember(
  conversationId: string,
  userId: string
): Promise<void> {
  await apiRequest<MessageResponse>(
    `/conversations/${encodeURIComponent(conversationId)}/participants/${encodeURIComponent(userId)}`,
    {
      method: "DELETE",
    }
  );
}

export async function updateGroupMemberRole(
  conversationId: string,
  userId: string,
  role: ConversationRole
): Promise<ConversationParticipant[]> {
  const response = await apiRequest<DataResponse<ConversationParticipant[]>>(
    `/conversations/${encodeURIComponent(conversationId)}/participants/${encodeURIComponent(userId)}/role`,
    {
      method: "PATCH",
      body: { role },
    }
  );
  return response.data;
}

export async function leaveGroup(
  conversationId: string
): Promise<{ groupDeleted: boolean; promotedUserId: string | null }> {
  const response = await apiRequest<
    DataResponse<{ groupDeleted: boolean; promotedUserId: string | null }>
  >(`/conversations/${encodeURIComponent(conversationId)}/leave`, {
    method: "POST",
  });
  return response.data;
}
