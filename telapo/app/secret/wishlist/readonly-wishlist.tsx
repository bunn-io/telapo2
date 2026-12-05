"use client";
import { User } from "@/generated/prisma/client";
import dynamic from "next/dynamic";
import { Card } from "@heroui/react";
import type { OutputData } from "@editorjs/editorjs";

const Editor = dynamic(() => import("@/components/editor/Editor"), {
  ssr: false,
});

export const ReadonlyWishlist = ({
  data,
  user,
}: {
  data?: unknown;
  user: Pick<User, "firstName" | "lastName">;
}) => {
  const hasData = Boolean(data);
  return (
    <>
      <Card className="max-w-4xl m-20 p-5">
        <Card.Header>
          <Card.Title className="text-2xl font-bold">
            {user.firstName} {user.lastName}&apos;s Wishlist
          </Card.Title>
          <Card.Description>
            You might get some inspiration from these ideas!
          </Card.Description>
        </Card.Header>

        <div className="w-full h-full m-5  prose max-w-none">
          {hasData && (
            <Editor
              data={data as OutputData}
              onChange={() => {}}
              readonly
              holder="wishlist"
            />
          )}
          {!hasData && <p>No wishlist found</p>}
        </div>
      </Card>
    </>
  );
};
