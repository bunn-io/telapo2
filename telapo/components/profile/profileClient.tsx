"use client";

import type { User } from "@/generated/prisma/client";
import { Button, Card, Form, Input, Label, TextField } from "@heroui/react";
import { UpdateProfile } from "./profileServer";
import { DataConfirmBanner } from "./DataConfirmBanner";

type ProfileProps = Pick<User, "email" | "familyGroup" | "firstName" | "lastName"> & {
  dataConfirmed: boolean;
};

export const ProfileEdit = (profile: ProfileProps) => {
  return (
    <div className="flex w-full max-w-2xl flex-col gap-4">
      {!profile.dataConfirmed && <DataConfirmBanner />}
      <Card className="w-full">
        <Card.Header>
          <Card.Title className="text-2xl text-[#e82f30]">Your details</Card.Title>
          <Card.Description>Your giftee sees your first name and family, so keep them right.</Card.Description>
        </Card.Header>
        <Card.Content>
          <ProfileForm {...profile} />
        </Card.Content>
      </Card>
    </div>
  );
};

export const ProfileForm = (profile: Pick<User, "email" | "familyGroup" | "firstName" | "lastName">) => {
  return (
    <Form action={UpdateProfile} className="flex w-full flex-col gap-4">
      <TextField isReadOnly type="email" value={profile.email}>
        <Label>📧 Email</Label>
        <Input variant="secondary" />
      </TextField>
      <TextField name="firstName" defaultValue={profile.firstName}>
        <Label>🎁 First name</Label>
        <Input variant="secondary" />
      </TextField>
      <TextField name="lastName" defaultValue={profile.lastName}>
        <Label>🎄 Last name</Label>
        <Input variant="secondary" />
      </TextField>
      <TextField isReadOnly value={profile.familyGroup}>
        <Label>🏠 You are part of</Label>
        <Input variant="secondary" />
      </TextField>
      <div className="flex w-full justify-end pt-2">
        <Button type="submit">Save changes</Button>
      </div>
    </Form>
  );
};
