import ProfileListItem from "@/components/profile-list-item";
import type { ProfileSummary } from "@/lib/content/types";

const ProfilesHomepageList = ({ profiles }: { profiles: ProfileSummary[] }) => {
  if (!profiles.length) {
    return (
      <div className="text-muted-foreground text-sm italic">
        No Montessorians yet. Check back soon!
      </div>
    );
  }

  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {profiles.map((profile) => (
        <li className="min-w-0" key={profile.slug}>
          <ProfileListItem profile={profile} />
        </li>
      ))}
    </ul>
  );
};

export default ProfilesHomepageList;
