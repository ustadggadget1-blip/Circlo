import { getReactionList, type ReactionListContext } from "../../../_shared/reaction-list";
export const onRequestGet=async(context:ReactionListContext):Promise<Response>=>getReactionList(context,"comment");
