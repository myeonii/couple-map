// 리포트 막대 색 (화면 리포트·다이어리 그림이 같이 씀)
import { THEMES } from '@/lib/places';

// 음식 종류 색: 음식점 주황 계열을 종류마다 조금씩 다르게 (테마는 THEMES 색)
export const FOOD_COLORS = { korean: '#ff7a59', chinese: '#e8590c', japanese: '#ffa94d', western: '#f783ac', asian: '#ffc078', bar: '#c2255c', snack: '#ffd43b', chicken: '#fab005', etc: '#ffb8a3' };
export const tasteColor = (t) => (t.food ? FOOD_COLORS[t.food] || FOOD_COLORS.etc : (THEMES[t.theme] || THEMES.etc).color);
export const tasteLabel = (t) => t.label || (THEMES[t.theme] || THEMES.etc).label;
export const TAG_COLORS = ['#f08a6c', '#f6b26b', '#8cc7a1', '#7fb3e0', '#b39ddb']; // 위시 취향 막대 색 (많은 순)
