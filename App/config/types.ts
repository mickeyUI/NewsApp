export type PostScope = 'local' | 'regional' | 'international';
export type PostContentType =
  | 'breaking'
  | 'update'
  | 'analysis'
  | 'announcement'
  | 'result';

export type Post = {
  id: string;
  channelSource: string;
  channelUsername: string;
  originalText: string;
  originalLanguage: 'am' | 'en';
  textAm: string;
  textEn: string;
  summarizedText?: string;
  category:
    | 'Politics'
    | 'Business'
    | 'Sports'
    | 'Health'
    | 'Entertainment'
    | 'International'
    | 'Technology'
    | 'Religion'
    | 'Neutral';
  topics?: string[];
  entities?: string[];
  scope?: PostScope;
  contentType?: PostContentType;
  storyClusterId?: string | null;
  importance: 1 | 2 | 3;
  isBreaking: boolean;
  viewCount: number;
  views?: number;
  read?: number;
  postedAt: string;
  scrapedAt: string;
  status: 'raw' | 'pending_review' | 'published';
  mediaUrl: string | null;
  headerImage?: string | null;
  mediaType: 'photo' | 'document' | null;
  commentCount: number;
};

export type RootStackParamList = {
  Home: undefined;
  Post: { post: Post };
};

// Categories the app supports
export const CATEGORIES = [
  'All',
  'Politics',
  'Business',
  'Sports',
  'Health',
  'Entertainment',
  'International',
  'Technology',
  'Religion',
  'Neutral',
] as const;

export type Category = typeof CATEGORIES[number];