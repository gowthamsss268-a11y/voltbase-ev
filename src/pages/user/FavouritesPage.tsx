import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Heart } from 'lucide-react';
import { stationService } from '@/src/services/station.service';
import { StationCard } from '@/src/components/stations/StationCard';
import { EmptyState, ErrorState, StationCardSkeleton } from '@/src/components/common/Feedback';
import { Button } from '@/src/components/common/Button';
import { useToast } from '@/src/contexts/ToastContext';
import type { Station } from '@/src/types';

export function FavouritesPage() {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const favQuery = useQuery({
    queryKey: ['favourites'],
    queryFn: () => stationService.getFavourites(),
  });

  const handleRemove = async (station: Station) => {
    try {
      await stationService.removeFavourite(station.id);
      queryClient.invalidateQueries({ queryKey: ['favourites'] });
      showToast({ title: 'Removed from favourites', variant: 'info' });
    } catch {
      showToast({ title: 'Failed to update favourites', variant: 'error' });
    }
  };

  const favourites = favQuery.data?.favourites ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1220]">
          Favourite Stations
        </h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Quick access to your bookmarked EV charging hubs across India.
        </p>
      </div>

      {favQuery.isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <StationCardSkeleton />
          <StationCardSkeleton />
        </div>
      ) : favQuery.isError ? (
        <ErrorState message="Unable to load favourites." onRetry={() => favQuery.refetch()} />
      ) : favourites.length === 0 ? (
        <EmptyState
          icon={<Heart className="h-6 w-6" />}
          title="No saved favourites yet"
          description="Tap the heart button on any charging station card to keep it handy here."
          action={
            <Link to="/find">
              <Button size="sm">Find Chargers</Button>
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {favourites.map((st) => (
            <StationCard
              key={st.id}
              station={st}
              isFavourite
              onToggleFavourite={handleRemove}
            />
          ))}
        </div>
      )}
    </div>
  );
}
