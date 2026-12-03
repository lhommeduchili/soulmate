import { useNavigate } from "react-router-dom";
import { Playlist } from "../../../shared/types";
import { PlaylistSelector } from "../components/PlaylistSelector";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { useLibraryContext } from "../context/LibraryContext";
import { useSpotifyAuthContext } from "../context/SpotifyAuthContext";

export function PlaylistsPage() {
  const navigate = useNavigate();
  const {
    searchResults,
    isSearching,
    addedPlaylists,
    clearAdded,
    removeAdded,
    addPlaylist,
  } = useLibraryContext();
  const { isAuthenticated, login } = useSpotifyAuthContext();

  const openPlaylist = (playlist: Playlist) => {
    const isPlaylist = (playlist.kind ?? "playlist") === "playlist";
    navigate({
      pathname: `/review/${playlist.type || "spotify"}/${encodeURIComponent(playlist.id)}`,
      search: isPlaylist
        ? new URLSearchParams({ name: playlist.name }).toString()
        : "",
    });
  };

  return (
    <ErrorBoundary componentName="playlists">
      <PlaylistSelector
        onSelect={openPlaylist}
        isAuthenticated={isAuthenticated}
        onLoginRequested={login}
        searchResults={searchResults}
        isSearching={isSearching}
        addedPlaylists={addedPlaylists}
        onClearAdded={clearAdded}
        onRemoveAdded={removeAdded}
        onImportSetlist={(playlist) => {
          addPlaylist(playlist);
          openPlaylist(playlist);
        }}
      />
    </ErrorBoundary>
  );
}
