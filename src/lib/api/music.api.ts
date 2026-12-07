import { apiRequest } from "./client";
import type { MusicLanguage, MusicTrack } from "@/types/chat";

type MusicListResponse = {
  success: boolean;
  data: MusicTrack[];
  filters: {
    genres: string[];
    moods: string[];
  };
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
};

type MusicDetailResponse = {
  success: boolean;
  data: MusicTrack;
};

export async function listMusicTracks(params?: {
  q?: string;
  language?: MusicLanguage;
  genre?: string;
  mood?: string;
  trending?: boolean;
  page?: number;
  limit?: number;
}): Promise<{
  items: MusicTrack[];
  filters: { genres: string[]; moods: string[] };
  pagination: MusicListResponse["pagination"];
}> {
  const response = await apiRequest<MusicListResponse>("/music", {
    query: {
      q: params?.q,
      language: params?.language,
      genre: params?.genre,
      mood: params?.mood,
      trending: params?.trending ? "true" : undefined,
      page: params?.page ?? 1,
      limit: params?.limit ?? 24,
    },
  });
  return {
    items: response.data,
    filters: response.filters,
    pagination: response.pagination,
  };
}

export async function getMusicTrackById(trackId: string): Promise<MusicTrack> {
  const response = await apiRequest<MusicDetailResponse>(
    `/music/${encodeURIComponent(trackId)}`
  );
  return response.data;
}
