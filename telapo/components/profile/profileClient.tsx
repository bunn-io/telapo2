import { User } from "@/generated/prisma/client";
import { Button, Form, Input, Label, TextField } from "@heroui/react";
import { UpdateProfile } from "./profileServer";
export const ProfileEdit = (
  profile: Pick<User, "email" | "familyGroup" | "firstName" | "lastName">
) => {
  return (
    <div className="relative rounded-xl  w-full md:w-[500px] h-full md:h-[550px]">
      <img
        className="w-full h-full absolute rounded-xl"
        src="/backgrounds/edited_profile_template.png"
        alt=""
      />
      <div className="absolute w-full h-full ">
        <div className="h-[20%] w-full"></div>
        <div className="w-full h-[80%] flex">
          <div className="w-[20%] h-full"></div>
          <div className="w-[60%] h-full pt-10">
            <ProfileForm {...profile}></ProfileForm>
          </div>
          <div className="w-[20%] h-full"></div>
        </div>
      </div>
    </div>
  );
};

const profileLabel = "play font-bold text-3xl text-[#1e312d]";

export const ProfileForm = (
  profile: Pick<User, "email" | "familyGroup" | "firstName" | "lastName">
) => {
  return (
    <Form action={UpdateProfile} className="flex w-full flex-col gap-2">
      <TextField isReadOnly type="email" value={profile.email}>
        <Label className={profileLabel}>Email</Label>
        <Input />
      </TextField>
      <TextField name="firstName" defaultValue={profile.firstName}>
        <Label className={profileLabel}>First Name</Label>
        <Input />
      </TextField>
      <TextField name="lastName" defaultValue={profile.lastName}>
        <Label className={profileLabel}>Last Name</Label>
        <Input />
      </TextField>
      <TextField isReadOnly value={profile.familyGroup}>
        <Label className={profileLabel}>You are part of</Label>
        <Input />
      </TextField>
      <div className="w-full flex justify-center pt-2">
        <Button type="submit">Save Changes</Button>
      </div>
    </Form>
  );
};
