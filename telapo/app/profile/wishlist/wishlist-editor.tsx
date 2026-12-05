"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import type { OutputData } from "@editorjs/editorjs";
import { Button, Card, toast } from "@heroui/react";
import sample from "./sample.json";

const Editor = dynamic(() => import("@/components/editor/Editor"), {
  ssr: false,
});

export const WishlistEditor = ({ initialData }: { initialData?: unknown }) => {
  const [editorData, setEditorData] = useState<OutputData | undefined>(
    (initialData ?? undefined) as OutputData | undefined
  );
  const [showSample, setShowSample] = useState<boolean>(
    Boolean(initialData) == false
  );

  return (
    <>
      <Card className="max-w-full lg:max-w-4xl md:m-20 p-5">
        <Card.Header className="flex flex-row justify-between items-center">
          <Card.Title className="text-2xl font-bold">
            My Secret Santa Wishlist
          </Card.Title>
          <Button
            isDisabled={showSample}
            onPress={async () => {
              const result = await fetch("/api/wishlist", {
                method: "POST",
                body: JSON.stringify({ data: editorData }),
              });
              if (!result.ok) {
                toast.danger("Failed to save wishlist", { timeout: 3000 });
                return;
              }
              const data = await result.json();
              if (data.success) {
                toast.success("Wishlist saved");
              } else {
                toast.danger("Failed to save wishlist", { timeout: 3000 });
              }
            }}
          >
            {showSample ? "Start Editing First" : "Save"}
          </Button>
        </Card.Header>
        <Card.Description>
          This is the place you can tell your secret santa what you want for
          christmas
        </Card.Description>
        {showSample ? (
          <div className="w-full h-full p-5  prose max-w-none relative overflow-clip">
            <div
              className=" absolute w-full h-full z-10 bg-slate-800/25 flex justify-center items-start"
              onClick={() => {
                setShowSample(false);
              }}
            >
              <div className="h-full">
                <Button
                  size="lg"
                  className="mt-4 sticky top-4"
                  onPress={() => setShowSample(false)}
                >
                  Create Your Own List!
                </Button>
              </div>
            </div>
            <Editor
              data={JSON.parse(sample.data)}
              onChange={setEditorData}
              holder="wishlist"
              readonly
            />
          </div>
        ) : (
          <div className="w-full h-full m-5  prose max-w-none">
            <Editor
              data={editorData}
              onChange={setEditorData}
              holder="wishlist"
            />
          </div>
        )}
      </Card>
    </>
  );
};
