import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { PlaylistReview } from "../components/PlaylistReview";
import { ErrorBoundary } from "../components/ErrorBoundary";

export function ReviewPage() {
  const { type, id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();

  if (!id || !type) return null;

  return (
    <ErrorBoundary componentName="review">
      <PlaylistReview
        key={`${type}/${id}`}
        playlistId={id}
        playlistName={params.get("name")?.trim() || undefined}
        playlistType={
          type as "spotify" | "youtube" | "setlist" | "soundcloud" | "bandcamp"
        }
        onBack={() => navigate("/")}
      />
    </ErrorBoundary>
  );
}
