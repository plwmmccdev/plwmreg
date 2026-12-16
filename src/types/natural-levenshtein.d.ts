declare module "natural/lib/natural/distance/levenshtein_distance.js" {
  const distance: {
    LevenshteinDistance(source: string, target: string): number;
  };
  export default distance;
}
